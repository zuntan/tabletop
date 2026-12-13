fn main() {
    #[cfg(feature = "desktop")]
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "desktop_ready",
            "desktop_close",
            "desktop_modal_open",
            "desktop_modal_close",
        ]),
    ))
    .expect("Unable to prepare desktop capabilities");
}
