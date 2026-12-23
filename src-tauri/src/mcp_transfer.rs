//! Only the MCP process sees these paths. The app exchanges bounded chunks
//! over the already approved channel, never a file name, path or filesystem grant.
use crate::file_common::{
    error, fingerprint, replace, resolve_types, Fingerprint, CHUNK, EXISTS, MAX,
};
use std::{
    fs::{self, File, OpenOptions},
    io::{self, Read, Write},
    path::{Path, PathBuf},
};

fn archive(path: &str) -> Result<PathBuf, String> {
    let p = Path::new(path);
    if !p.is_absolute()
        || !p
            .extension()
            .is_some_and(|e| e.eq_ignore_ascii_case("tabletop"))
    {
        return Err("Specify an absolute .tabletop path on the MCP host".into());
    }
    #[cfg(windows)]
    if !matches!(p.components().next(),Some(std::path::Component::Prefix(v)) if matches!(v.kind(), std::path::Prefix::Disk(_)))
        || path[2..].contains(':')
    {
        return Err("Use a local drive path".into());
    }
    // The save path resolver rejects both existing and dangling symlinks.
    resolve_types(path, None, true, &["tabletop"])
}

pub(crate) struct Input {
    file: File,
    path: PathBuf,
    original: Fingerprint,
    read: u64,
}
impl Input {
    pub fn open(path: &str) -> Result<Self, String> {
        let path = archive(path)?;
        let original = fingerprint(&path)?.ok_or("File not found")?;
        if !(1..=MAX).contains(&original.size) {
            return Err("Desk file must be 1–250000000 bytes".into());
        }
        let file = File::open(&path).map_err(error)?;
        Ok(Self {
            file,
            path,
            original,
            read: 0,
        })
    }
    pub fn size(&self) -> u64 {
        self.original.size
    }
    fn pull(&mut self, n: usize) -> io::Result<Vec<u8>> {
        if !(1..=CHUNK).contains(&n) || self.read + n as u64 > self.size() {
            return Err(io::ErrorKind::InvalidData.into());
        }
        let mut bytes = vec![0; n];
        self.file.read_exact(&mut bytes)?;
        self.read += n as u64;
        if self.read == self.size()
            && fingerprint(&self.path).map_err(io::Error::other)?.as_ref() != Some(&self.original)
        {
            return Err(io::Error::other("Source changed during transfer"));
        }
        Ok(bytes)
    }
}

pub(crate) struct Output {
    file: Option<File>,
    temp: PathBuf,
    path: PathBuf,
    original: Option<Fingerprint>,
    written: u64,
}
impl Drop for Output {
    fn drop(&mut self) {
        drop(self.file.take());
        let _ = fs::remove_file(&self.temp);
    }
}
impl Output {
    pub fn create(path: &str, overwrite: bool) -> Result<Self, String> {
        let path = archive(path)?;
        let original = fingerprint(&path)?;
        if original.is_some() && !overwrite {
            return Err(EXISTS.into());
        }
        let nonce = getrandom::u64().map_err(|_| "Random generator unavailable")?;
        let temp = path.with_file_name(format!(".tabletop-{nonce:016x}.tmp"));
        let mut options = OpenOptions::new();
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let file = options
            .create_new(true)
            .write(true)
            .open(&temp)
            .map_err(error)?;
        Ok(Self {
            file: Some(file),
            temp,
            path,
            original,
            written: 0,
        })
    }
    fn push(&mut self, bytes: &[u8]) -> io::Result<()> {
        if self.written == 0 && !bytes.starts_with(b"PK\x03\x04") {
            return Err(io::ErrorKind::InvalidData.into());
        }
        self.file
            .as_mut()
            .ok_or(io::ErrorKind::BrokenPipe)?
            .write_all(bytes)?;
        self.written += bytes.len() as u64;
        Ok(())
    }
    fn commit(&mut self) -> Result<(), String> {
        self.file
            .take()
            .ok_or("Incomplete export")?
            .sync_all()
            .map_err(error)?;
        if self.path.symlink_metadata().is_ok_and(|m| m.is_symlink())
            || fingerprint(&self.path)? != self.original
        {
            return Err("Destination changed during transfer. Existing file preserved.".into());
        }
        replace(&self.temp, &self.path, self.original.is_some())
    }
}

pub(crate) enum Transfer {
    Import(Input),
    Export(Output),
    Pdf(Vec<u8>),
}
impl Transfer {
    pub fn pull(&mut self, n: usize) -> io::Result<Vec<u8>> {
        match self {
            Self::Import(input) => input.pull(n),
            _ => Err(io::ErrorKind::InvalidData.into()),
        }
    }
    pub fn push(&mut self, bytes: &[u8]) -> io::Result<()> {
        if !(1..=CHUNK).contains(&bytes.len()) || self.transferred() + bytes.len() as u64 > MAX {
            return Err(io::ErrorKind::InvalidData.into());
        }
        match self {
            Self::Export(out) => out.push(bytes),
            Self::Pdf(out) => {
                if out.is_empty() && !bytes.starts_with(b"%PDF-") {
                    return Err(io::ErrorKind::InvalidData.into());
                }
                out.extend_from_slice(bytes);
                Ok(())
            }
            _ => Err(io::ErrorKind::InvalidData.into()),
        }
    }
    fn transferred(&self) -> u64 {
        match self {
            Self::Import(input) => input.read,
            Self::Export(out) => out.written,
            Self::Pdf(out) => out.len() as u64,
        }
    }
    pub fn finish(&mut self, byte_length: u64) -> Result<(), String> {
        if byte_length == 0 || byte_length != self.transferred() {
            return Err("Incomplete desktop transfer".into());
        }
        match self {
            Self::Import(input) if byte_length != input.size() => Err("Truncated import".into()),
            Self::Export(out) => out.commit(),
            _ => Ok(()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_complete_transfers_commit_and_partial_files_are_removed() {
        let root = std::env::temp_dir().join(format!("tt-export-{}", getrandom::u64().unwrap()));
        fs::create_dir(&root).unwrap();
        let file = root.join("試験.tabletop");
        let p = file.to_str().unwrap();
        let bytes = b"PK\x03\x04data";
        assert!(Output::create("relative.tabletop", true).is_err());
        assert!(Output::create(root.join("file.txt").to_str().unwrap(), true).is_err());
        {
            let mut tr = Transfer::Export(Output::create(p, false).unwrap());
            assert!(tr.pull(10).is_err());
            assert!(tr.push(b"no archive").is_err());
            tr.push(bytes).unwrap();
            assert!(tr.finish(200).is_err());
            assert!(!file.exists());
        }
        assert_eq!(root.read_dir().unwrap().count(), 0);
        {
            let mut tr = Transfer::Export(Output::create(p, false).unwrap());
            tr.push(bytes).unwrap();
            tr.finish(bytes.len() as u64).unwrap();
        }
        assert!(Output::create(p, false).is_err());
        let mut read = Transfer::Import(Input::open(p).unwrap());
        assert!(read.pull(CHUNK + 1).is_err());
        assert!(read.pull(0).is_err());
        assert!(read.push(bytes).is_err());
        assert_eq!(read.pull(3).unwrap(), &bytes[..3]);
        assert!(read.finish(3).is_err());
        assert_eq!(read.pull(5).unwrap(), &bytes[3..]);
        assert!(read.pull(1).is_err());
        read.finish(8).unwrap();
        drop(read);
        {
            let mut tr = Transfer::Export(Output::create(p, true).unwrap());
            tr.push(bytes).unwrap();
            fs::write(&file, b"human edit").unwrap();
            assert!(tr.finish(8).is_err());
        }
        assert_eq!(fs::read(&file).unwrap(), b"human edit");
        #[cfg(unix)]
        {
            let link = root.join("link.tabletop");
            std::os::unix::fs::symlink(&file, &link).unwrap();
            assert!(Output::create(link.to_str().unwrap(), true).is_err());
            assert!(Input::open(link.to_str().unwrap()).is_err());
        }
        fs::remove_dir_all(root).unwrap();
    }
}
