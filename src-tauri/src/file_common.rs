//! Path validation and atomic commits shared by the GUI and display-free bridge.
use std::{
    fs,
    path::{Path, PathBuf},
    time::SystemTime,
};
pub(crate) const MAX: u64 = 250_000_000;
pub(crate) const CHUNK: usize = 1_000_000;
pub(crate) const EXISTS: &str = "A file with this name already exists. Confirm before overwriting.";
pub(crate) fn error(e: impl std::fmt::Display) -> String {
    e.to_string()
}
#[derive(Debug, PartialEq)]
pub(crate) struct Fingerprint {
    pub(crate) size: u64,
    modified: Option<SystemTime>,
    identity: (u64, u64),
}
// An opaque, in-memory comparison value. Decimal strings keep nanoseconds and file IDs
// intact across webviews where JavaScript numbers would round large integers.
#[cfg(feature = "desktop")]
pub(crate) fn disk_version(file: Option<&Fingerprint>) -> String {
    let Some(file) = file else {
        return "missing".into();
    };
    let modified = file
        .modified
        .map(|time| match time.duration_since(SystemTime::UNIX_EPOCH) {
            Ok(time) => time.as_nanos() as i128,
            Err(before) => -(before.duration().as_nanos() as i128),
        });
    format!(
        "{}:{modified:?}:{}:{}",
        file.size, file.identity.0, file.identity.1
    )
}
pub(crate) fn fingerprint(path: &Path) -> Result<Option<Fingerprint>, String> {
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
#[cfg(feature = "desktop")]
pub(crate) fn resolve(path: &str, base: Option<&str>, save: bool) -> Result<PathBuf, String> {
    resolve_types(path, base, save, &["tabletop", "zip"])
}
pub(crate) fn resolve_types(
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
pub(crate) fn replace(temp: &Path, target: &Path, overwrite: bool) -> Result<(), String> {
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
