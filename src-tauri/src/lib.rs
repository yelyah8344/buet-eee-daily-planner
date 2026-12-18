use std::fs;
use std::path::PathBuf;
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::Manager;

#[cfg(windows)]
mod account;
#[cfg(windows)]
mod assistant;
#[cfg(windows)]
mod learn;
#[cfg(windows)]
mod learn_cli;

mod storage;
#[cfg(windows)]
mod study;

use tauri_plugin_notification::NotificationExt;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

const OCR_PS_SCRIPT: &str = r#"
param([string]$DirPath)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType=WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType=WindowsRuntime]

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.IsGenericMethod
} | Select-Object -First 1)

function Await-WinRt($op, $type) {
  $t = $asTaskGeneric.MakeGenericMethod($type).Invoke($null, @($op))
  $t.Wait()
  $t.Result
}

$ocr = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if ($null -eq $ocr) {
  $langs = [Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages
  if ($langs.Count -eq 0) {
    throw "No Windows OCR language pack installed."
  }
  $en = $langs | Where-Object { $_.LanguageTag -like 'en*' } | Select-Object -First 1
  if ($null -eq $en) { $en = $langs[0] }
  $ocr = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($en)
}

$files = Get-ChildItem -LiteralPath $DirPath -Filter '*.png' | Sort-Object Name
$out = New-Object System.Collections.ArrayList
foreach ($f in $files) {
  $fs = [System.IO.File]::OpenRead($f.FullName)
  try {
    $stream = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($fs)
    $dec = Await-WinRt ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bmp = Await-WinRt ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $res = Await-WinRt ($ocr.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
    $words = New-Object System.Collections.ArrayList
    foreach ($line in $res.Lines) {
      foreach ($w in $line.Words) {
        $null = $words.Add(@{
          text = $w.Text
          x = [Math]::Round($w.BoundingRect.X, 1)
          y = [Math]::Round($w.BoundingRect.Y, 1)
          w = [Math]::Round($w.BoundingRect.Width, 1)
          h = [Math]::Round($w.BoundingRect.Height, 1)
        })
      }
    }
    $null = $out.Add(@{
      id = [System.IO.Path]::GetFileNameWithoutExtension($f.Name)
      width = $bmp.PixelWidth
      height = $bmp.PixelHeight
      words = @($words)
    })
  } finally {
    $fs.Dispose()
  }
}
ConvertTo-Json -InputObject @($out) -Depth 6 -Compress
"#;

fn decode_base64(input: &str) -> Result<Vec<u8>, String> {
    fn val(b: u8) -> Option<u8> {
        match b {
            b'A'..=b'Z' => Some(b - b'A'),
            b'a'..=b'z' => Some(b - b'a' + 26),
            b'0'..=b'9' => Some(b - b'0' + 52),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    }
    let clean: Vec<u8> = input
        .bytes()
        .filter(|b| !b.is_ascii_whitespace())
        .collect();
    if clean.len() % 4 != 0 {
        return Err("Invalid base64 image payload".into());
    }
    let mut out = Vec::with_capacity((clean.len() / 4) * 3);
    for chunk in clean.chunks_exact(4) {
        let a = val(chunk[0]).ok_or("Invalid base64 character")?;
        let b = val(chunk[1]).ok_or("Invalid base64 character")?;
        let p2 = chunk[2] == b'=';
        let p3 = chunk[3] == b'=';
        let c = if p2 { 0 } else { val(chunk[2]).ok_or("Invalid base64 character")? };
        let d = if p3 { 0 } else { val(chunk[3]).ok_or("Invalid base64 character")? };
        out.push((a << 2) | (b >> 4));
        if !p2 {
            out.push((b << 4) | (c >> 2));
        }
        if !p3 {
            out.push((c << 6) | d);
        }
    }
    Ok(out)
}

fn is_safe_ocr_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 48
        && id.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

struct TempDirGuard(PathBuf);
impl Drop for TempDirGuard {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[tauri::command]
async fn ocr_routine_images(items: Vec<(String, String)>) -> Result<String, String> {
    if items.is_empty() {
        return Ok("[]".into());
    }
    if items.len() > 80 {
        return Err("Too many OCR regions in one scan".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join(format!(
            "buet-ocr-{}-{}",
            std::process::id(),
            nanos
        ));
        fs::create_dir_all(&dir).map_err(|e| format!("Failed creating temp dir: {e}"))?;
        let _guard = TempDirGuard(dir.clone());

        let mut total_bytes: usize = 0;
        for (id, b64) in items {
            if !is_safe_ocr_id(&id) {
                return Err("Invalid OCR region id".into());
            }
            let payload = b64
                .split_once(',')
                .map(|(_, rest)| rest)
                .unwrap_or(b64.as_str());
            let bytes = decode_base64(payload)?;
            total_bytes = total_bytes.saturating_add(bytes.len());
            if total_bytes > 30 * 1024 * 1024 {
                return Err("Uploaded routine image payload is too large".into());
            }
            fs::write(dir.join(format!("{id}.png")), bytes)
                .map_err(|e| format!("Failed writing temp image: {e}"))?;
        }

        let ps_path = dir.join("ocr.ps1");
        fs::write(&ps_path, OCR_PS_SCRIPT)
            .map_err(|e| format!("Failed writing OCR script: {e}"))?;

        let mut cmd = Command::new("powershell.exe");
        cmd.args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
        ])
        .arg(&ps_path)
        .arg("-DirPath")
        .arg(&dir);

        #[cfg(windows)]
        cmd.creation_flags(0x08000000);

        let output = cmd
            .output()
            .map_err(|e| format!("Failed launching Windows OCR: {e}"))?;
        if !output.status.success() {
            let err = String::from_utf8_lossy(&output.stderr);
            return Err(format!("Windows OCR failed: {}", err.trim()));
        }
        let json = String::from_utf8(output.stdout)
            .map_err(|e| format!("OCR output was not UTF-8: {e}"))?;
        Ok(json.trim().to_string())
    })
    .await
    .map_err(|e| format!("OCR task failed: {e}"))?
}

/// Study session transcripts ("<session title>.md").
fn is_valid_transcript_filename(filename: &str) -> bool {
    filename.len() > 3 && filename.len() <= 300 && filename.ends_with(".md")
}

fn is_valid_circuit_lab_filename(filename: &str) -> bool {
    let Some((stem, extension)) = filename.strip_prefix("circuit-lab-").and_then(|name| name.rsplit_once('.')) else {
        return false;
    };
    let stem = if let Some((base, suffix)) = stem.rsplit_once(" (") {
        if !suffix.strip_suffix(')').is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit())) {
            return false;
        }
        base
    } else {
        stem
    };
    matches!(extension, "cir" | "svg" | "png" | "csv")
        && !stem.is_empty()
        && stem.len() <= 300
        && stem.chars().all(|c| c.is_alphanumeric() || matches!(c, '-' | '_' | ' '))
}

fn is_valid_lab_sheet_filename(filename: &str) -> bool {
    let Some(stem) = filename.strip_prefix("buet-lab-sheet-").and_then(|name| name.strip_suffix(".pdf")) else { return false };
    let stem = if let Some((base, suffix)) = stem.rsplit_once(" (") {
        if !suffix.strip_suffix(')').is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit())) {
            return false;
        }
        base
    } else { stem };
    !stem.is_empty() && stem.len() <= 150 &&
        stem.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

fn is_valid_export_filename(filename: &str) -> bool {
    let Some(stem) = filename.strip_prefix("bsd-export-").and_then(|n| n.strip_suffix(".json")) else {
        return false;
    };
    // The webview names a second export on the same day "bsd-export-2026-12-13 (1).json".
    let date = match stem.split_once(" (") {
        Some((date, n)) if n.strip_suffix(')').is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit())) => date,
        Some(_) => return false,
        None => stem,
    };
    if date.len() != 10 {
        return false;
    }
    let date = date.as_bytes();
    date[4] == b'-'
        && date[7] == b'-'
        && date[0].is_ascii_digit()
        && date[1].is_ascii_digit()
        && date[2].is_ascii_digit()
        && date[3].is_ascii_digit()
        && date[5].is_ascii_digit()
        && date[6].is_ascii_digit()
        && date[8].is_ascii_digit()
        && date[9].is_ascii_digit()
}

#[tauri::command]
fn show_planner_reminder(app: tauri::AppHandle, body: String) -> Result<(), String> {
    if body.trim().is_empty() || body.chars().count() > 350 {
        return Err("Invalid reminder text".into());
    }
    app.notification()
        .builder()
        .title("BUET EEE Workspace")
        .body(body)
        .show()
        .map_err(|error| error.to_string())
}

/// Installs rustls' ring crypto provider for the whole process. Must run before any
/// reqwest Client is built: without it reqwest panics and the app dies on launch (1.8.0).
#[cfg(windows)]
pub(crate) fn install_tls_provider() {
    // Err only means a provider is already installed, which is fine.
    let _ = rustls::crypto::ring::default_provider().install_default();
}

pub fn run() {
    #[cfg(windows)]
    install_tls_provider();
    let builder = tauri::Builder::default();
    #[cfg(windows)]
    let planner_commands: fn(tauri::ipc::Invoke<tauri::Wry>) -> bool = tauri::generate_handler![ocr_routine_images, show_planner_reminder, storage::storage_save, account::planner_account_request, account::planner_account_challenge, account::planner_lab_sheet, account::planner_course_book,
        assistant::assistant_status, assistant::assistant_open_setup, assistant::assistant_ask,
        assistant::ollama_state, assistant::ollama_start, assistant::ollama_pull,
        learn::learn_chat, learn::learn_models, learn::learn_cancel, learn::learn_keys_status, learn::learn_key_set, learn::learn_cli_setup, learn::learn_open_link,
        study::study_reading_list, study::study_open_reading, study::study_handbook];
    #[cfg(windows)]
    let builder = builder.invoke_handler(move |invoke: tauri::ipc::Invoke<tauri::Wry>| {
        if invoke.message.webview().label() != "main" {
            invoke.resolver.reject("Planner commands are available only in the main window.");
            return true;
        }
        planner_commands(invoke)
    });
    #[cfg(not(windows))]
    let builder = builder.invoke_handler(tauri::generate_handler![ocr_routine_images, show_planner_reminder, storage::storage_save]);
    builder
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .setup(|app| {
            #[cfg(windows)]
            app.manage(learn::LearnState::new());
            #[cfg(windows)]
            app.manage(assistant::Assistant::new().map_err(|_| "The AI assistant could not initialize its HTTP client.".to_owned()));
            let window = tauri::WebviewWindowBuilder::new(
                app,
                "main",
                tauri::WebviewUrl::App("index.html".into()),
            )
            .initialization_script(storage::boot_script(app.handle()))
            .title("BUET EEE Workspace")
            .inner_size(1200.0, 800.0)
            .zoom_hotkeys_enabled(cfg!(windows))
            .resizable(true)
            .on_navigation(|url| {
                let scheme = url.scheme();
                let allowed_origin = scheme == "tauri"
                    || ((scheme == "http" || scheme == "https")
                        && url.host_str() == Some("tauri.localhost"))
                    // `tauri dev` serves frontendDist from its built-in server on 127.0.0.1:1430.
                    || (cfg!(debug_assertions)
                        && scheme == "http"
                        && matches!(url.host_str(), Some("127.0.0.1" | "localhost"))
                        && url.port() == Some(1430));
                if !allowed_origin {
                    return false;
                }
                let path = url.path();
                (path == "/" || path == "/index.html") && url.query().is_none()
            })
            .on_new_window(|_url, _features| {
                tauri::webview::NewWindowResponse::Deny
            })
            .on_download(|_webview, event| match event {
                tauri::webview::DownloadEvent::Requested { url, destination } => {
                    if url.scheme() != "blob" {
                        return false;
                    }
                    destination
                        .file_name()
                        .and_then(|n| n.to_str())
                        .is_some_and(|n| is_valid_export_filename(n) || is_valid_transcript_filename(n) ||
                            is_valid_circuit_lab_filename(n) || is_valid_lab_sheet_filename(n))
                }
                tauri::webview::DownloadEvent::Finished { .. } => true,
                _ => true,
            })
            .build()?;
            let _ = window.center();
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running BUET EEE Workspace");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn download_names_are_limited_to_app_labelled_lab_pdfs() {
        assert!(is_valid_lab_sheet_filename("buet-lab-sheet-simple-pendulum.pdf"));
        assert!(is_valid_lab_sheet_filename("buet-lab-sheet-simple-pendulum (2).pdf"));
        assert!(!is_valid_lab_sheet_filename("buet-lab-sheet-../simple-pendulum.pdf"));
        assert!(!is_valid_lab_sheet_filename("buet-lab-sheet-simple-pendulum.exe"));
        assert!(!is_valid_lab_sheet_filename("simple-pendulum.pdf"));
    }

    #[test]
    fn downloads_allow_planner_exports_transcripts_and_circuit_lab_files() {
        assert!(is_valid_export_filename("bsd-export-2026-12-13.json"));
        assert!(is_valid_export_filename("bsd-export-2026-12-13 (1).json"));
        assert!(!is_valid_export_filename("bsd-export-2026-12-13 (x).json"));
        assert!(!is_valid_export_filename("bsd-export-2026-12-13 ().json"));
        assert!(!is_valid_export_filename("bsd-export-2026-12-1.json"));
        assert!(!is_valid_export_filename("evil.exe"));
        assert!(is_valid_transcript_filename("EEE 205 1.1 Windings (1).md"));
        assert!(!is_valid_transcript_filename(".md"));
        assert!(!is_valid_transcript_filename("a.md.exe"));
        assert!(is_valid_circuit_lab_filename("circuit-lab-RC low-pass (2).csv"));
        assert!(is_valid_circuit_lab_filename("circuit-lab-Voltage divider.png"));
        assert!(!is_valid_circuit_lab_filename("circuit-lab-Voltage divider.exe"));
        assert!(!is_valid_circuit_lab_filename("circuit-lab-../divider.svg"));
        assert!(!is_valid_circuit_lab_filename("circuit-lab-.cir"));
        assert!(!is_valid_circuit_lab_filename("diagram.svg"));
    }
}
