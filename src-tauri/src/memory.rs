//! The files of her memory, in `memory` next to the settings. What is in them is up to src/memory.js.

use std::{io::Write, path::PathBuf};

use crate::settings;

const FOLDERS: [&str; 2] = ["chats", "topics"];

fn folder() -> Result<PathBuf, String> {
    settings::file("memory").ok_or("I can't find your home folder.".into())
}

/// "chats/2027-01-01.md" or "topics/Exam.md", and nothing that leads elsewhere.
fn allowed(file: &str) -> bool {
    let Some((folder, name)) = file.split_once('/') else {
        return false;
    };
    FOLDERS.contains(&folder)
        && name.len() > 3
        && name.ends_with(".md")
        && !name.starts_with('.')
        && !name.contains(|c: char| c.is_control() || r#"\/:*?"<>|"#.contains(c))
}

/// (name, text) of every file.
#[tauri::command]
pub async fn memory() -> Result<Vec<(String, String)>, String> {
    let root = folder()?;
    let mut files = vec![];
    for folder in FOLDERS {
        let Ok(list) = std::fs::read_dir(root.join(folder)) else {
            continue; // nothing there yet
        };
        for entry in list.flatten() {
            let name = format!("{folder}/{}", entry.file_name().to_string_lossy());
            if allowed(&name) {
                if let Ok(text) = std::fs::read_to_string(entry.path()) {
                    files.push((name, text.replace("\r\n", "\n")));
                }
            }
        }
    }
    Ok(files)
}

/// Adds to the end of a file; a new one begins with `head`.
#[tauri::command]
pub async fn memory_add(file: String, head: String, text: String) -> Result<(), String> {
    if !allowed(&file) {
        return Err(format!("{file} isn't a place in my memory."));
    }
    let path = folder()?.join(&file);
    let write = || {
        std::fs::create_dir_all(path.parent().expect("has a folder"))?;
        let new = !path.exists();
        let mut f = std::fs::File::options()
            .create(true)
            .append(true)
            .open(&path)?;
        f.write_all(format!("{}{text}", if new { &head } else { "" }).as_bytes())
    };
    write().map_err(|e| format!("I couldn't write that into my memory: {e}"))
}

#[tauri::command]
pub fn open_memory() {
    if let Ok(path) = folder() {
        let _ = std::fs::create_dir_all(&path);
        let _ = std::process::Command::new("explorer").arg(path).spawn();
    }
}

#[cfg(test)]
mod tests {
    use super::allowed;

    #[test]
    fn she_writes_only_into_her_memory() {
        assert!(allowed("chats/2027-01-01.md") && allowed("topics/Exam.md"));
        for bad in [
            "topics/../x.md",
            "../settings.json",
            "topics/a\\b.md",
            "topics/a:b.md",
            "other/a.md",
            "topics/.md",
            "a.md",
        ] {
            assert!(!allowed(bad), "{bad}");
        }
    }
}
