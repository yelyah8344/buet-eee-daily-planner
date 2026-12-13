// Study tab helpers: the course reading lists in the user's own study folder (listed and opened, never copied).
use std::fs;
use std::path::{Path, PathBuf};
use tauri::WebviewWindow;

// Theory courses with study routes (study-catalog.js), L-1 T-1 to L-2 T-2.
const COURSES: [&str; 20] = [
    "CSE 109", "EEE 101", "MATH 157", "MATH 159", "PHY 121",
    "EEE 105", "PHY 165", "CHEM 101", "MATH 257", "HUM 277",
    "EEE 201", "EEE 203", "EEE 211", "MATH 259", "HUM 135",
    "EEE 205", "EEE 207", "EEE 209", "MATH 357", "ME 267",
];
const MAX_HANDBOOK_BYTES: u64 = 32 * 1024 * 1024;

fn main_window(window: &WebviewWindow) -> Result<(), String> {
    if window.label() == "main" {
        Ok(())
    } else {
        Err("Open the study tab in the main planner window.".into())
    }
}

fn study_root(root: &str, course: &str) -> Result<PathBuf, String> {
    if !COURSES.contains(&course) {
        return Err("Unknown study course.".into());
    }
    let root = Path::new(root);
    if root.as_os_str().is_empty() || !root.is_absolute() || !root.is_dir() {
        return Err("Choose an existing study folder for this term.".into());
    }
    Ok(root.to_path_buf())
}

/// Entries of `dir` that are folders, by name.
fn subdirs(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|entry| entry.path().is_dir())
        .filter_map(|entry| entry.file_name().into_string().ok())
        .collect();
    names.sort();
    names
}

/// The course folder: `EEE 205`, or one named like `EEE 101 (Electrical Circuits 1)`.
fn course_folder(root: &Path, course: &str) -> PathBuf {
    let exact = root.join(course);
    if exact.is_dir() {
        return exact;
    }
    let prefix = format!("{course} (");
    subdirs(root)
        .into_iter()
        .find(|name| name.starts_with(&prefix))
        .map(|name| root.join(name))
        .unwrap_or(exact)
}

fn reading_dir(root: &str, course: &str) -> Result<PathBuf, String> {
    let root = study_root(root, course)?;
    Ok(course_folder(&root, course).join("Reading List"))
}

/// The compiled handbook: `<term>\N-N Handbooks\EEE101.pdf`, else `<course>\Handbook\EEE101.pdf`.
fn handbook_path(root: &Path, course: &str) -> Option<PathBuf> {
    let file = format!("{}.pdf", course.replace(' ', ""));
    let shared = subdirs(root)
        .into_iter()
        .filter(|name| name.ends_with(" Handbooks"))
        .map(|name| root.join(name).join(&file));
    let own = std::iter::once(course_folder(root, course).join("Handbook").join(&file));
    shared.chain(own).find(|path| path.is_file())
}

fn reading_files(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|entry| entry.path().is_file())
        .filter_map(|entry| entry.file_name().into_string().ok())
        .filter(|name| name.to_ascii_lowercase().ends_with(".pdf"))
        .collect();
    names.sort();
    names
}

#[tauri::command]
pub fn study_reading_list(window: WebviewWindow, root: String, course: String) -> Result<Vec<String>, String> {
    main_window(&window)?;
    Ok(reading_files(&reading_dir(&root, &course)?))
}

/// The course handbook's bytes, for the Study tutor's section text (every term; no handbook
/// PDFs ship with the app). Read from the user's study folder, never copied.
#[tauri::command]
pub fn study_handbook(window: WebviewWindow, root: String, course: String) -> Result<tauri::ipc::Response, String> {
    main_window(&window)?;
    let root = study_root(&root, &course)?;
    let path = handbook_path(&root, &course).ok_or("The handbook PDF was not found in this term's study folder.")?;
    let size = fs::metadata(&path).map_err(|e| e.to_string())?.len();
    if size > MAX_HANDBOOK_BYTES {
        return Err("The handbook PDF is too large to read.".into());
    }
    let bytes = fs::read(&path).map_err(|e| e.to_string())?;
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
pub fn study_open_reading(window: WebviewWindow, root: String, course: String, name: String) -> Result<(), String> {
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    main_window(&window)?;
    let dir = reading_dir(&root, &course)?;
    if !reading_files(&dir).contains(&name) {
        return Err("That reading file is no longer in the study folder.".into());
    }
    let operation = crate::assistant::wide("open");
    let file = crate::assistant::wide(&dir.join(&name).to_string_lossy());
    let result = unsafe {
        ShellExecuteW(std::ptr::null_mut(), operation.as_ptr(), file.as_ptr(), std::ptr::null(), std::ptr::null(), 1)
    } as isize;
    if result <= 32 {
        return Err("Windows could not open the reading file.".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_root(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("bsd-study-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn finds_course_folders_with_a_name_suffix() {
        let root = temp_root("course");
        fs::create_dir_all(root.join("EEE 101 (Electrical Circuits 1)").join("Reading List")).unwrap();
        fs::create_dir_all(root.join("EEE 205")).unwrap();
        assert_eq!(course_folder(&root, "EEE 101"), root.join("EEE 101 (Electrical Circuits 1)"));
        assert_eq!(course_folder(&root, "EEE 205"), root.join("EEE 205"));
        assert!(reading_dir(root.to_str().unwrap(), "EEE 999").is_err());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn finds_the_term_handbook_then_the_course_copy() {
        let root = temp_root("handbook");
        fs::create_dir_all(root.join("1-1 Handbooks")).unwrap();
        fs::write(root.join("1-1 Handbooks").join("EEE101.pdf"), b"%PDF").unwrap();
        fs::create_dir_all(root.join("CSE 109 (C Programming)").join("Handbook")).unwrap();
        fs::write(root.join("CSE 109 (C Programming)").join("Handbook").join("CSE109.pdf"), b"%PDF").unwrap();
        assert_eq!(handbook_path(&root, "EEE 101"), Some(root.join("1-1 Handbooks").join("EEE101.pdf")));
        assert_eq!(handbook_path(&root, "CSE 109"), Some(root.join("CSE 109 (C Programming)").join("Handbook").join("CSE109.pdf")));
        assert_eq!(handbook_path(&root, "MATH 157"), None);
        let _ = fs::remove_dir_all(&root);
    }
}
