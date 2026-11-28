use base64::{engine::general_purpose::STANDARD, Engine};
use serde_json::{json, Value};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};

const MAX_FILE: usize = 250 * 1024 * 1024;

fn desk_path(path: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(path);
    if path.extension().and_then(|v| v.to_str()) != Some("tabletop") {
        return Err("Use a .tabletop file".into());
    }
    if !path.is_absolute() {
        return Err("Use an absolute file path".into());
    }
    Ok(path)
}

/// The frontend owns the shared ZIP validator/encoder. Rust only reads/writes bytes.
pub fn request(input: Value) -> Result<Value, String> {
    let path = desk_path(input["path"].as_str().ok_or("File path is required")?)?;
    match input["action"].as_str() {
        Some("load") => {
            let file = fs::File::open(&path).map_err(|e| e.to_string())?;
            if file.metadata().map_err(|e| e.to_string())?.len() > MAX_FILE as u64 {
                return Err("Desk exceeds 250MB".into());
            }
            use std::io::Read;
            let mut bytes = Vec::new();
            file.take((MAX_FILE + 1) as u64)
                .read_to_end(&mut bytes)
                .map_err(|e| e.to_string())?;
            if bytes.len() > MAX_FILE {
                return Err("Desk exceeds 250MB".into());
            }
            Ok(
                json!({"path":path,"archiveDataUrl":format!("data:application/zip;base64,{}",STANDARD.encode(bytes))}),
            )
        }
        Some("save") => {
            let encoded = input["snapshot"]["archiveDataUrl"]
                .as_str()
                .ok_or("Encoded desk is required")?;
            let payload = encoded
                .strip_prefix("data:application/zip;base64,")
                .or_else(|| encoded.strip_prefix("data:application/octet-stream;base64,"))
                .ok_or("Invalid archive encoding")?;
            if payload.len() > (MAX_FILE + 2) / 3 * 4 {
                return Err("Desk exceeds 250MB".into());
            }
            let bytes = STANDARD.decode(payload).map_err(|e| e.to_string())?;
            if bytes.len() > MAX_FILE {
                return Err("Desk exceeds 250MB".into());
            }
            if !bytes.starts_with(b"PK\x03\x04") {
                return Err("Expected a ZIP desk archive".into());
            }
            atomic_save(&path, &bytes, input["overwrite"].as_bool() == Some(true))?;
            Ok(json!({"path":path}))
        }
        _ => Err("Unsupported desktop file request".into()),
    }
}

fn atomic_save(path: &Path, bytes: &[u8], overwrite: bool) -> Result<(), String> {
    let parent = path.parent().ok_or("Missing parent directory")?;
    let mut file = tempfile::NamedTempFile::new_in(parent).map_err(|e| e.to_string())?;
    file.write_all(bytes)
        .and_then(|_| file.as_file().sync_all())
        .map_err(|e| e.to_string())?;
    if overwrite {
        file.persist(path).map_err(|e| e.error.to_string())?;
    } else {
        file.persist_noclobber(path).map_err(|e| {
            if e.error.kind() == std::io::ErrorKind::AlreadyExists {
                "A file with this name already exists. Confirm before overwriting.".into()
            } else {
                e.error.to_string()
            }
        })?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn save_never_overwrites_without_permission_and_load_preserves_bytes() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("desk.tabletop");
        let archive = "data:application/zip;base64,UEsDBGJvZHk=";
        let save = json!({"action":"save","path":path,"snapshot":{"archiveDataUrl":archive}});
        request(save.clone()).unwrap();
        assert!(request(save.clone())
            .unwrap_err()
            .contains("Confirm before overwriting"));
        assert_eq!(
            request(json!({"action":"load","path":path})).unwrap()["archiveDataUrl"],
            archive
        );
        let mut replace = save;
        replace["overwrite"] = json!(true);
        request(replace).unwrap();
    }
    #[test]
    fn reject_non_desk_paths_and_invalid_archives() {
        assert!(request(json!({"action":"load","path":"relative.tabletop"})).is_err());
        assert!(request(json!({"action":"load","path":"/tmp/secret.txt"})).is_err());
        assert!(request(json!({"action":"save","path":"/tmp/desk.tabletop","snapshot":{"archiveDataUrl":"data:application/zip;base64,YmFk"}})).is_err());
    }
}
