//! Planner data file in the app data dir, with rotating backups.
//!
//! Layout (under `app_data_dir`, e.g. %APPDATA%\com.buet.eeeworkspace):
//!   planner-data.json            current data  {format, rev, savedAt, data:{key: string}}
//!   planner-data.prev.json       the version before the last save
//!   backups/planner-data-YYYY-MM-DD.json   one per day (UTC), newest KEEP_DAILY kept
//!   backups/localstorage-migration-<unix>.json   copy taken when data first moved out of localStorage
//!   planner-data.corrupt-<unix>.json   unreadable file set aside, never deleted

use serde_json::{json, Map, Value};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

const FILE: &str = "planner-data.json";
const PREV: &str = "planner-data.prev.json";
const BACKUP_DIR: &str = "backups";
const DAILY_PREFIX: &str = "planner-data-";
const KEEP_DAILY: usize = 14;
const FORMAT: u64 = 1;
const MAX_BYTES: usize = 50 * 1024 * 1024;

static LOCK: Mutex<()> = Mutex::new(());

fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Could not find the app data folder: {e}"))?;
    fs::create_dir_all(dir.join(BACKUP_DIR))
        .map_err(|e| format!("Could not create {}: {e}", dir.display()))?;
    Ok(dir)
}

fn unix_now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// UTC calendar date for a unix timestamp (Howard Hinnant's civil_from_days).
fn utc_date(secs: u64) -> String {
    let z = (secs / 86_400) as i64 + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}-{m:02}-{d:02}")
}

/// Parse a data file. Returns (rev, data) only if every value is a string.
fn read_file(path: &Path) -> Option<(u64, Map<String, Value>)> {
    let text = fs::read_to_string(path).ok()?;
    let doc: Value = serde_json::from_str(&text).ok()?;
    let data = doc.get("data")?.as_object()?.clone();
    if !data.values().all(Value::is_string) {
        return None;
    }
    Some((doc.get("rev").and_then(Value::as_u64).unwrap_or(0), data))
}

fn newest_backup(dir: &Path) -> Option<PathBuf> {
    let mut files = daily_backups(dir);
    files.pop()
}

fn daily_backups(dir: &Path) -> Vec<PathBuf> {
    let mut files: Vec<PathBuf> = fs::read_dir(dir.join(BACKUP_DIR))
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| {
            p.file_name()
                .and_then(|n| n.to_str())
                .is_some_and(|n| n.starts_with(DAILY_PREFIX) && n.ends_with(".json"))
        })
        .collect();
    files.sort();
    files
}

fn write_atomic(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let tmp = path.with_extension("json.tmp");
    {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(bytes)?;
        f.sync_all()?;
    }
    fs::rename(&tmp, path)
}

fn load(app: &AppHandle) -> Value {
    let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let dir = match data_dir(app) {
        Ok(dir) => dir,
        Err(message) => return json!({"status": "error", "message": message}),
    };
    let main = dir.join(FILE);
    if !main.exists() {
        return json!({"status": "missing"});
    }
    if let Some((rev, data)) = read_file(&main) {
        return json!({"status": "ok", "rev": rev, "data": data});
    }
    // Unreadable: set it aside (never delete) and fall back to the newest good copy.
    let aside = dir.join(format!("planner-data.corrupt-{}.json", unix_now()));
    let _ = fs::rename(&main, &aside);
    let fallbacks = [Some(dir.join(PREV)), newest_backup(&dir)];
    for path in fallbacks.into_iter().flatten() {
        if let Some((rev, data)) = read_file(&path) {
            return json!({"status": "recovered", "rev": rev, "data": data,
                "source": path.display().to_string(), "aside": aside.display().to_string()});
        }
    }
    json!({"status": "corrupt", "aside": aside.display().to_string()})
}

/// Script run before any page script: hands the stored data to `bsd-store.js`.
pub fn boot_script(app: &AppHandle) -> String {
    format!("window.__BSD_STORE_BOOT__ = {};", load(app))
}

#[tauri::command]
pub fn storage_save(
    app: AppHandle,
    data: Map<String, Value>,
    rev: u64,
    migrate: bool,
) -> Result<(), String> {
    let mut size = 0usize;
    for (key, value) in &data {
        let Some(text) = value.as_str() else {
            return Err(format!("Planner data for {key} is not text."));
        };
        if !key.starts_with("bsd_") || key.len() > 100 {
            return Err("Refused to save an unknown storage key.".into());
        }
        size += key.len() + text.len();
    }
    if size > MAX_BYTES {
        return Err("Planner data is too large to save.".into());
    }

    let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let dir = data_dir(&app)?;
    let main = dir.join(FILE);
    let now = unix_now();
    let fail = |what: &str, e: std::io::Error| format!("Could not {what} in {}: {e}", dir.display());

    let doc = json!({"format": FORMAT, "rev": rev, "savedAt": now, "data": data});
    let bytes = serde_json::to_vec_pretty(&doc).map_err(|e| e.to_string())?;

    if migrate {
        let copy = dir.join(BACKUP_DIR).join(format!("localstorage-migration-{now}.json"));
        write_atomic(&copy, &bytes).map_err(|e| fail("write the migration backup", e))?;
    }
    if main.exists() && read_file(&main).is_some() {
        let daily = dir.join(BACKUP_DIR).join(format!("{DAILY_PREFIX}{}.json", utc_date(now)));
        if !daily.exists() {
            fs::copy(&main, &daily).map_err(|e| fail("write the daily backup", e))?;
            let files = daily_backups(&dir);
            for old in files.iter().take(files.len().saturating_sub(KEEP_DAILY)) {
                let _ = fs::remove_file(old);
            }
        }
        fs::copy(&main, dir.join(PREV)).map_err(|e| fail("write the previous copy", e))?;
    }
    write_atomic(&main, &bytes).map_err(|e| fail("save planner data", e))
}

#[cfg(test)]
mod tests {
    use super::utc_date;

    #[test]
    fn utc_dates() {
        assert_eq!(utc_date(0), "1970-01-01");
        assert_eq!(utc_date(951_782_400), "2000-02-29");
        assert_eq!(utc_date(1_796_947_200), "2026-12-11");
    }
}
