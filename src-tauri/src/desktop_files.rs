//! Bounded archive transfer and atomic replacement. Format validation stays shared in TypeScript.
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex,
    },
    time::{Duration, Instant, SystemTime},
};
use tauri::Manager;
const MAX: u64 = 250_000_000;
const CHUNK: usize = 1_000_000;
const EXISTS: &str = "A file with this name already exists. Confirm before overwriting.";
static NEXT: AtomicU64 = AtomicU64::new(1);
fn token() -> String {
    format!(
        "{}-{}",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::SeqCst)
    )
}
fn error(e: impl std::fmt::Display) -> String {
    e.to_string()
}
#[derive(Debug, PartialEq)]
struct Fingerprint {
    size: u64,
    modified: Option<SystemTime>,
    identity: (u64, u64),
}
fn fingerprint(path: &Path) -> Result<Option<Fingerprint>, String> {
    match fs::metadata(path) {
        Ok(m) => {
            if !m.is_file() {
                return Err("The path is not a regular file".into());
            }
            #[cfg(unix)]
            let identity = {
                use std::os::unix::fs::MetadataExt;
                (m.dev(), m.ino())
            };
            #[cfg(not(unix))]
            let identity = (0, 0);
            Ok(Some(Fingerprint {
                size: m.len(),
                modified: m.modified().ok(),
                identity,
            }))
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(error(e)),
    }
}
fn resolve(path: &str, base: Option<&str>, save: bool) -> Result<PathBuf, String> {
    resolve_types(path, base, save, &["tabletop", "zip"])
}
fn resolve_types(
    path: &str,
    base: Option<&str>,
    save: bool,
    types: &[&str],
) -> Result<PathBuf, String> {
    if path.is_empty() || path.len() > 4096 || path.contains('\0') {
        return Err("Invalid file path".into());
    }
    let mut p = PathBuf::from(path);
    if !p.is_absolute() {
        let base = base
            .filter(|s| Path::new(s).is_absolute())
            .ok_or("An absolute file path is required")?;
        p = Path::new(base).parent().ok_or("Invalid base path")?.join(p);
    }
    if save && p.extension().is_none() {
        p.set_extension(types[0]);
    }
    if !p
        .extension()
        .and_then(|s| s.to_str())
        .is_some_and(|s| types.contains(&s.to_ascii_lowercase().as_str()))
    {
        return Err("Unexpected file extension".into());
    }
    if p.symlink_metadata()
        .is_ok_and(|m| m.file_type().is_symlink())
    {
        if save {
            return Err("Saving through a symbolic link is not allowed".into());
        }
        let real = fs::canonicalize(p).map_err(error)?;
        if !real
            .extension()
            .and_then(|s| s.to_str())
            .is_some_and(|s| types.contains(&s.to_ascii_lowercase().as_str()))
        {
            return Err("Unexpected resolved file extension".into());
        }
        return Ok(real);
    }
    if p.exists() {
        return fs::canonicalize(p).map_err(error);
    }
    let parent = fs::canonicalize(p.parent().ok_or("Invalid file path")?).map_err(error)?;
    Ok(parent.join(p.file_name().ok_or("Invalid file path")?))
}
struct Temp {
    file: File,
    temp: PathBuf,
    target: PathBuf,
    total: u64,
    written: u64,
    overwrite: bool,
    original: Option<Fingerprint>,
}
impl Drop for Temp {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.temp);
    }
}
enum Stream {
    Read {
        file: File,
        path: PathBuf,
        total: u64,
        read: u64,
        original: Fingerprint,
    },
    Write(Temp),
}
struct Transfer {
    id: String,
    touched: Instant,
    stream: Stream,
}
#[derive(Default)]
pub struct Transfers(Mutex<Option<Transfer>>);
#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "camelCase", deny_unknown_fields)]
pub enum Operation {
    AgentPath {
        path: String,
        pdf: bool,
    },
    ReadAsset {
        path: String,
    },
    ExportAsset {
        extension: String,
        data: String,
    },
    BeginPdf {
        path: String,
        overwrite: bool,
        total: u64,
    },
    BeginSave {
        path: String,
        overwrite: bool,
        total: u64,
    },
    Write {
        id: String,
        data: String,
    },
    Commit {
        id: String,
    },
    BeginRead {
        path: String,
        base: Option<String>,
    },
    Read {
        id: String,
    },
    FinishRead {
        id: String,
    },
    Abort {
        id: String,
    },
}
fn replace(temp: &Path, target: &Path, overwrite: bool) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::ffi::OsStrExt;
        use windows_sys::Win32::Storage::FileSystem::{
            MoveFileExW, MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH,
        };
        let a: Vec<_> = temp.as_os_str().encode_wide().chain(Some(0)).collect();
        let b: Vec<_> = target.as_os_str().encode_wide().chain(Some(0)).collect();
        let flags = MOVEFILE_WRITE_THROUGH
            | if overwrite {
                MOVEFILE_REPLACE_EXISTING
            } else {
                0
            };
        if unsafe { MoveFileExW(a.as_ptr(), b.as_ptr(), flags) } == 0 {
            return Err(error(std::io::Error::last_os_error()));
        }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        if overwrite {
            fs::rename(temp, target).map_err(error)
        } else {
            fs::hard_link(temp, target).map_err(|e| {
                if e.kind() == std::io::ErrorKind::AlreadyExists {
                    EXISTS.into()
                } else {
                    error(e)
                }
            })?;
            fs::remove_file(temp).map_err(error)
        }
    }
}
fn dispatch(slot: &mut Option<Transfer>, op: Operation) -> Result<Value, String> {
    if slot
        .as_ref()
        .is_some_and(|t| t.touched.elapsed() > Duration::from_secs(300))
    {
        slot.take();
    }
    let pdf = matches!(&op, Operation::BeginPdf { .. });
    match op {
        Operation::AgentPath { path, pdf } => {
            let mut target = PathBuf::from(&path);
            let extension = if pdf { "pdf" } else { "tabletop" };
            if path.is_empty()
                || path.len() > 4096
                || path.chars().any(char::is_control)
                || !path.ends_with(&format!(".{extension}"))
            {
                return Err("Invalid export or desk path".into());
            }
            if !target.is_absolute() {
                if path.contains(['/', '\\', ':']) || target.file_name().is_none() {
                    return Err("Use an absolute path or a basename".into());
                }
                let root = std::env::var_os("TABLETOP_SAVE_ROOT")
                    .map(PathBuf::from)
                    .or_else(|| {
                        std::env::home_dir().map(|home| home.join(".tabletop").join("saves"))
                    })
                    .ok_or("Missing save root")?;
                fs::create_dir_all(&root).map_err(error)?;
                target = root.join(target);
            }
            // As with browser saves, refuse symlink destinations even when reading.
            let resolved = resolve_types(
                target.to_str().ok_or("Invalid path")?,
                None,
                true,
                &[extension],
            )?;
            Ok(json!(resolved))
        }
        Operation::ReadAsset { path } => {
            let root = std::env::var_os("TABLETOP_ASSET_ROOT")
                .map(PathBuf::from)
                .unwrap_or_else(std::env::temp_dir);
            let root = fs::canonicalize(root).map_err(error)?;
            if !Path::new(&path).is_absolute() {
                return Err("Asset path must be absolute".into());
            }
            let file = fs::canonicalize(path).map_err(error)?;
            if !file.starts_with(root) || !file.is_file() {
                return Err("Expected a regular file under the asset root".into());
            }
            let mut bytes = Vec::new();
            File::open(file)
                .map_err(error)?
                .take(10_000_001)
                .read_to_end(&mut bytes)
                .map_err(error)?;
            if bytes.is_empty() || bytes.len() > 10_000_000 {
                return Err("Invalid asset size".into());
            }
            Ok(json!(STANDARD.encode(bytes)))
        }
        Operation::ExportAsset { extension, data } => {
            if !matches!(extension.as_str(), "png" | "jpg" | "gif" | "webp" | "svg")
                || data.len() > 13_333_336
            {
                return Err("Invalid asset".into());
            }
            let bytes = STANDARD.decode(data).map_err(error)?;
            if bytes.len() > 10_000_000 {
                return Err("Asset exceeds 10 MB".into());
            }
            let name = format!(
                "tabletop-{:016x}{:016x}.{extension}",
                getrandom::u64().map_err(error)?,
                getrandom::u64().map_err(error)?
            );
            let path = std::env::temp_dir().join(name);
            Ok(json!(save_export(
                path.to_str().ok_or("Invalid temp path")?,
                &extension,
                false,
                &bytes
            )?))
        }
        Operation::BeginPdf {
            path,
            overwrite,
            total,
        }
        | Operation::BeginSave {
            path,
            overwrite,
            total,
        } => {
            if slot.is_some() {
                return Err("Another file transfer is active".into());
            }
            if total == 0 || total > MAX {
                return Err("Desk exceeds 250MB or is empty".into());
            }
            let target = if pdf {
                resolve_types(&path, None, true, &["pdf"])?
            } else {
                resolve(&path, None, true)?
            };
            let original = fingerprint(&target)?;
            if original.is_some() && !overwrite {
                return Err(EXISTS.into());
            }
            if original.is_some()
                && fs::metadata(&target)
                    .map_err(error)?
                    .permissions()
                    .readonly()
            {
                return Err("The destination is read-only".into());
            }
            let id = token();
            let mut opened = None;
            for _ in 0..32 {
                let temp = target
                    .parent()
                    .unwrap()
                    .join(format!(".tabletop-{}.tmp", token()));
                let mut options = OpenOptions::new();
                options.write(true).create_new(true);
                #[cfg(unix)]
                {
                    use std::os::unix::fs::OpenOptionsExt;
                    options.mode(0o600);
                }
                match options.open(&temp) {
                    Ok(file) => {
                        opened = Some((file, temp));
                        break;
                    }
                    Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
                    Err(e) => return Err(error(e)),
                }
            }
            let (file, temp) = opened.ok_or("Could not create temporary file")?;
            *slot = Some(Transfer {
                id: id.clone(),
                touched: Instant::now(),
                stream: Stream::Write(Temp {
                    file,
                    temp,
                    target,
                    total,
                    written: 0,
                    overwrite,
                    original,
                }),
            });
            Ok(
                json!({"id":id,"path":slot.as_ref().and_then(|t|match &t.stream {Stream::Write(w)=>Some(w.target.to_string_lossy()),_=>None})}),
            )
        }
        Operation::BeginRead { path, base } => {
            if slot.is_some() {
                return Err("Another file transfer is active".into());
            }
            let path = resolve(&path, base.as_deref(), false)?;
            let original = fingerprint(&path)?.ok_or("File not found")?;
            if original.size == 0 || original.size > MAX {
                return Err("Desk exceeds 250MB or is empty".into());
            }
            let file = File::open(&path).map_err(error)?;
            let id = token();
            let total = original.size;
            let name = path.to_string_lossy().to_string();
            *slot = Some(Transfer {
                id: id.clone(),
                touched: Instant::now(),
                stream: Stream::Read {
                    file,
                    path,
                    total,
                    read: 0,
                    original,
                },
            });
            Ok(json!({"id":id,"total":total,"path":name}))
        }
        Operation::Abort { id } => {
            if slot.as_ref().is_some_and(|t| t.id == id) {
                slot.take();
            }
            Ok(json!({}))
        }
        op => {
            let id = match &op {
                Operation::Write { id, .. }
                | Operation::Read { id }
                | Operation::Commit { id }
                | Operation::FinishRead { id } => id,
                _ => unreachable!(),
            };
            if slot.as_ref().is_none_or(|t| &t.id != id) {
                return Err("File transfer is no longer available".into());
            }
            let mut transfer = slot.take().unwrap();
            transfer.touched = Instant::now();
            let result = match (&mut transfer.stream, op) {
                (Stream::Write(w), Operation::Write { data, .. }) => {
                    if data.len() > 1_333_336 {
                        return Err("File chunk too large".into());
                    }
                    let bytes = STANDARD.decode(data).map_err(error)?;
                    if bytes.is_empty()
                        || bytes.len() > CHUNK
                        || w.written + bytes.len() as u64 > w.total
                    {
                        return Err("Invalid file chunk".into());
                    }
                    w.file.write_all(&bytes).map_err(error)?;
                    w.written += bytes.len() as u64;
                    Some(json!({"written":w.written}))
                }
                (Stream::Write(w), Operation::Commit { .. }) => {
                    if w.written != w.total {
                        return Err("Incomplete file transfer".into());
                    }
                    w.file.sync_all().map_err(error)?;
                    let current = fingerprint(&w.target)?;
                    if current != w.original {
                        return Err(if !w.overwrite && current.is_some() {
                            EXISTS.into()
                        } else {
                            "The destination changed during saving".into()
                        });
                    }
                    replace(&w.temp, &w.target, w.overwrite)?;
                    #[cfg(unix)]
                    if let Ok(dir) = File::open(w.target.parent().unwrap()) {
                        let _ = dir.sync_all();
                    }
                    return Ok(json!({"path":w.target.to_string_lossy(),"bytes":w.total}));
                }
                (
                    Stream::Read {
                        file, total, read, ..
                    },
                    Operation::Read { .. },
                ) => {
                    let n = (*total - *read).min(CHUNK as u64) as usize;
                    if n == 0 {
                        return Err("The file transfer is complete".into());
                    }
                    let mut bytes = vec![0; n];
                    file.read_exact(&mut bytes).map_err(error)?;
                    *read += n as u64;
                    Some(json!({"data":STANDARD.encode(bytes)}))
                }
                (
                    Stream::Read {
                        path,
                        total,
                        read,
                        original,
                        ..
                    },
                    Operation::FinishRead { .. },
                ) => {
                    if read != total || fingerprint(path)?.as_ref() != Some(original) {
                        return Err("The file changed during loading".into());
                    }
                    return Ok(json!({}));
                }
                _ => return Err("Unexpected file transfer operation".into()),
            };
            *slot = Some(transfer);
            Ok(result.unwrap())
        }
    }
}
#[tauri::command]
pub async fn desktop_file_io(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    operation: Operation,
) -> Result<Value, String> {
    if window.label() != "main" {
        return Err("Unexpected window".into());
    }
    if app
        .state::<crate::shell::NativeModal>()
        .0
        .load(Ordering::SeqCst)
        && !matches!(operation, Operation::Abort { .. })
    {
        return Err("A modal window is open".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Transfers>();
        let mut slot = state
            .0
            .lock()
            .map_err(|_| "File transfer state unavailable")?;
        dispatch(&mut slot, operation)
    })
    .await
    .map_err(error)?
}
/// Generated exports use the same atomic replacement and destination-change checks as desks.
pub(crate) fn save_export(
    path: &str,
    extension: &str,
    overwrite: bool,
    bytes: &[u8],
) -> Result<String, String> {
    if !["pdf", "png", "svg", "jpg", "gif", "webp"].contains(&extension)
        || bytes.is_empty()
        || bytes.len() as u64 > MAX
    {
        return Err("Invalid export".into());
    }
    let target = prepare_export_target(path, extension)?;
    if target.original.is_some() && !overwrite {
        return Err(EXISTS.into());
    }
    save_export_target(target, bytes)
}
pub(crate) struct ExportTarget {
    target: PathBuf,
    original: Option<Fingerprint>,
}
impl ExportTarget {
    pub(crate) fn exists(&self) -> bool {
        self.original.is_some()
    }
    pub(crate) fn path(&self) -> String {
        self.target.to_string_lossy().into_owned()
    }
}
pub(crate) fn prepare_export_target(path: &str, extension: &str) -> Result<ExportTarget, String> {
    let types = if extension == "jpg" {
        vec!["jpg", "jpeg"]
    } else {
        vec![extension]
    };
    let target = resolve_types(path, None, true, &types)?;
    let original = fingerprint(&target)?;
    if original.is_some()
        && fs::metadata(&target)
            .map_err(error)?
            .permissions()
            .readonly()
    {
        return Err("The destination is read-only".into());
    }
    Ok(ExportTarget { target, original })
}
pub(crate) fn save_export_target(selected: ExportTarget, bytes: &[u8]) -> Result<String, String> {
    let overwrite = selected.exists();
    let ExportTarget { target, original } = selected;
    if fingerprint(&target)? != original {
        return Err("The destination changed after confirmation".into());
    }
    let temp = target
        .parent()
        .unwrap()
        .join(format!(".tabletop-{}.tmp", token()));
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut output = Temp {
        file: options.open(&temp).map_err(error)?,
        temp,
        target,
        total: bytes.len() as u64,
        written: 0,
        overwrite,
        original,
    };
    output.file.write_all(bytes).map_err(error)?;
    output.file.sync_all().map_err(error)?;
    if fingerprint(&output.target)? != output.original {
        return Err("The destination changed during saving".into());
    }
    replace(&output.temp, &output.target, overwrite)?;
    #[cfg(unix)]
    if let Ok(parent) = File::open(output.target.parent().unwrap()) {
        let _ = parent.sync_all();
    }
    Ok(output.target.to_string_lossy().to_string())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn agent_paths_keep_desk_pdf_and_asset_operations_separate() {
        let mut slot = None;
        for path in [
            "../file.tabletop",
            "folder/file.tabletop",
            "file.pdf",
            "file.zip",
            "file.tabletop\0.tabletop",
        ] {
            assert!(dispatch(
                &mut slot,
                Operation::AgentPath {
                    path: path.into(),
                    pdf: false
                }
            )
            .is_err());
        }
        let root = std::env::temp_dir().join(format!("tabletop-agent-test-{}", token()));
        fs::create_dir(&root).unwrap();
        let name = root.join("original.tabletop");
        fs::write(&name, b"keep").unwrap();
        let path = name.to_str().unwrap().to_owned();
        assert!(dispatch(
            &mut slot,
            Operation::BeginPdf {
                path: path.clone(),
                overwrite: true,
                total: 4
            }
        )
        .is_err());
        assert!(dispatch(&mut slot, Operation::AgentPath { path, pdf: true }).is_err());
        assert!(dispatch(
            &mut slot,
            Operation::ExportAsset {
                extension: "tabletop".into(),
                data: STANDARD.encode("invalid")
            }
        )
        .is_err());
        #[cfg(unix)]
        {
            let link = root.join("alias.tabletop");
            std::os::unix::fs::symlink(&name, &link).unwrap();
            assert!(dispatch(
                &mut slot,
                Operation::AgentPath {
                    path: link.to_str().unwrap().into(),
                    pdf: false
                }
            )
            .is_err());
        }
        assert!(slot.is_none());
        assert_eq!(fs::read(name).unwrap(), b"keep");
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn atomic_file_roundtrip_and_failure() {
        let root = std::env::temp_dir().join(format!("tabletop-files-test-{}", token()));
        fs::create_dir(&root).unwrap();
        let path = root.join("test.tabletop");
        let name = path.to_str().unwrap().to_string();
        let mut slot = None;
        let id = dispatch(
            &mut slot,
            Operation::BeginSave {
                path: name.clone(),
                overwrite: false,
                total: 4,
            },
        )
        .unwrap()["id"]
            .as_str()
            .unwrap()
            .to_string();
        dispatch(
            &mut slot,
            Operation::Write {
                id: id.clone(),
                data: STANDARD.encode(b"test"),
            },
        )
        .unwrap();
        dispatch(&mut slot, Operation::Commit { id }).unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"test");
        assert_eq!(
            dispatch(
                &mut slot,
                Operation::BeginSave {
                    path: name.clone(),
                    overwrite: false,
                    total: 4
                }
            )
            .unwrap_err(),
            EXISTS
        );
        let id = dispatch(
            &mut slot,
            Operation::BeginSave {
                path: name.clone(),
                overwrite: true,
                total: 4,
            },
        )
        .unwrap()["id"]
            .as_str()
            .unwrap()
            .to_string();
        assert!(dispatch(&mut slot, Operation::Commit { id }).is_err());
        assert_eq!(fs::read(&path).unwrap(), b"test");
        assert!(slot.is_none());
        assert_eq!(fs::read_dir(&root).unwrap().count(), 1);
        let r = dispatch(
            &mut slot,
            Operation::BeginRead {
                path: name,
                base: None,
            },
        )
        .unwrap();
        let id = r["id"].as_str().unwrap().to_string();
        assert_eq!(
            dispatch(&mut slot, Operation::Read { id: id.clone() }).unwrap()["data"],
            STANDARD.encode(b"test")
        );
        dispatch(&mut slot, Operation::FinishRead { id }).unwrap();
        assert!(slot.is_none());
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn concurrent_change_abort_and_bounds_preserve_destination() {
        let root = std::env::temp_dir().join(format!("tabletop-files-test-{}", token()));
        fs::create_dir(&root).unwrap();
        let path = root.join("guard.tabletop");
        let name = path.to_str().unwrap().to_string();
        fs::write(&path, b"original").unwrap();
        let mut slot = None;
        let begin = |slot: &mut Option<Transfer>| {
            dispatch(
                slot,
                Operation::BeginSave {
                    path: name.clone(),
                    overwrite: true,
                    total: 4,
                },
            )
            .unwrap()["id"]
                .as_str()
                .unwrap()
                .to_string()
        };
        let id = begin(&mut slot);
        dispatch(
            &mut slot,
            Operation::Write {
                id: id.clone(),
                data: STANDARD.encode(b"new!"),
            },
        )
        .unwrap();
        fs::write(&path, b"changed elsewhere").unwrap();
        assert!(dispatch(&mut slot, Operation::Commit { id })
            .unwrap_err()
            .contains("changed"));
        assert_eq!(fs::read(&path).unwrap(), b"changed elsewhere");
        assert!(slot.is_none());
        let id = begin(&mut slot);
        dispatch(&mut slot, Operation::Abort { id }).unwrap();
        assert!(slot.is_none());
        assert_eq!(fs::read_dir(&root).unwrap().count(), 1);
        let id = begin(&mut slot);
        assert!(dispatch(
            &mut slot,
            Operation::Write {
                id,
                data: STANDARD.encode(b"too long")
            }
        )
        .is_err());
        assert!(slot.is_none());
        assert_eq!(fs::read_dir(&root).unwrap().count(), 1);
        assert_eq!(fs::read(&path).unwrap(), b"changed elsewhere");
        assert!(dispatch(
            &mut slot,
            Operation::BeginSave {
                path: name,
                overwrite: true,
                total: MAX + 1
            }
        )
        .is_err());
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn export_grant_rejects_changes_and_symlinks() {
        let root = std::env::temp_dir().join(format!("tabletop-grant-test-{}", token()));
        fs::create_dir(&root).unwrap();
        let path = root.join("image.png");
        fs::write(&path, b"first").unwrap();
        let grant = prepare_export_target(path.to_str().unwrap(), "png").unwrap();
        fs::write(&path, b"changed after approval").unwrap();
        assert!(save_export_target(grant, b"new").is_err());
        assert_eq!(fs::read(&path).unwrap(), b"changed after approval");
        #[cfg(unix)]
        {
            let other = root.join("secret.txt");
            fs::write(&other, b"secret").unwrap();
            let link = root.join("alias.png");
            std::os::unix::fs::symlink(&other, &link).unwrap();
            assert!(prepare_export_target(link.to_str().unwrap(), "png").is_err());
            assert!(resolve(link.to_str().unwrap(), None, false).is_err());
            assert_eq!(fs::read(other).unwrap(), b"secret");
        }
        #[cfg(unix)]
        {
            let path = root.join("new.png");
            let grant = prepare_export_target(path.to_str().unwrap(), "png").unwrap();
            assert!(!grant.exists());
            std::os::unix::fs::symlink(root.join("absent"), &path).unwrap();
            assert!(save_export_target(grant, b"new").is_err());
            assert!(path.symlink_metadata().unwrap().file_type().is_symlink());
        }
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn export_save_uses_its_format_and_requires_overwrite() {
        let root = std::env::temp_dir().join(format!("tabletop-export-test-{}", token()));
        fs::create_dir(&root).unwrap();
        let path = root.join("image.png");
        let name = path.to_str().unwrap();
        save_export(name, "png", false, b"first").unwrap();
        assert_eq!(
            save_export(name, "png", false, b"other").unwrap_err(),
            EXISTS
        );
        assert_eq!(fs::read(&path).unwrap(), b"first");
        save_export(name, "png", true, b"other").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"other");
        assert!(save_export(name, "pdf", true, b"bad extension").is_err());
        assert_eq!(fs::read_dir(&root).unwrap().count(), 1);
        fs::remove_dir_all(root).unwrap();
    }
}
