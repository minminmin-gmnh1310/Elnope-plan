use std::{
    fs,
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
};
use tauri::Manager;

fn folder(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let path = app
        .path()
        .download_dir()
        .map_err(|e| e.to_string())?
        .join("Elnope Flow")
        .join("Du an da xuat");
    fs::create_dir_all(&path).map_err(|e| e.to_string())?;
    Ok(path)
}

fn save(dir: &Path, name: &str, bytes: &[u8]) -> Result<String, String> {
    let ext = [".elnope.json", ".md", ".svg", ".png"]
        .into_iter()
        .find(|ext| name.ends_with(ext))
        .ok_or("Định dạng không hợp lệ")?;
    let stem = name.trim_end_matches(ext);
    if stem.is_empty() || !stem.chars().all(|c| c.is_alphanumeric() || c == '-') {
        return Err("Tên tệp không hợp lệ".into());
    }
    let mut stem = stem.chars().take(90).collect::<String>();
    let upper = stem.to_ascii_uppercase();
    if matches!(upper.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || upper.starts_with("COM")
        || upper.starts_with("LPT")
    {
        stem.insert_str(0, "plan-");
    }
    for n in 0..10000 {
        let file = if n == 0 {
            format!("{stem}{ext}")
        } else {
            format!("{stem} ({n}){ext}")
        };
        let path = dir.join(file);
        match fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)
        {
            Ok(mut f) => {
                if let Err(e) = f.write_all(bytes).and_then(|_| f.sync_all()) {
                    drop(f);
                    let _ = fs::remove_file(&path);
                    return Err(e.to_string());
                }
                return Ok(path.display().to_string());
            }
            Err(e) if e.kind() == ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.to_string()),
        }
    }
    Err("Quá nhiều tệp trùng tên".into())
}

#[tauri::command]
pub fn save_plan_export(
    app: tauri::AppHandle,
    name: String,
    bytes: Vec<u8>,
) -> Result<String, String> {
    save(&folder(&app)?, &name, &bytes)
}

#[tauri::command]
pub fn open_plan_exports(app: tauri::AppHandle) -> Result<(), String> {
    std::process::Command::new("explorer.exe")
        .arg(folder(&app)?)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[test]
fn export_paths() {
    let dir = std::env::temp_dir().join(format!(
        "plan-export-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    fs::create_dir(&dir).unwrap();
    for name in ["học.elnope.json", "học.md", "học.png", "học.svg"] {
        let first = save(&dir, name, &[0, 255]).unwrap();
        let second = save(&dir, name, &[1]).unwrap();
        assert_ne!(first, second);
        assert_eq!(fs::read(&first).unwrap(), [0, 255]);
        fs::remove_file(first).unwrap();
        fs::remove_file(second).unwrap();
    }
    for bad in ["../bad.md", "bad.exe", "C:bad.png"] {
        assert!(save(&dir, bad, &[]).is_err());
    }
    fs::remove_dir(dir).unwrap();
}
