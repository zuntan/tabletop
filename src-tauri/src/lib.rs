use std::path::PathBuf;

pub mod files;

pub fn connection_path() -> PathBuf {
    if let Some(path) = std::env::var_os("TABLETOP_DESKTOP_CONNECTION") {
        return path.into();
    }
    directories::BaseDirs::new()
        .expect("A user data directory is required")
        .data_local_dir()
        .join("io.github.zuntan.tabletop.desktop-prototype/connection.json")
}
