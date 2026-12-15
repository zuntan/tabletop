fn main() {
    #[cfg(feature = "desktop")]
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "desktop_preview_upload",
            "desktop_preview_read",
            "desktop_preview_save",
            "desktop_preview_external",
            "desktop_preview_close",
            "desktop_open_url",
            "desktop_ready",
            "desktop_close",
            "desktop_modal_open",
            "desktop_modal_close",
            "desktop_file_io",
            "desktop_file_choose",
            "desktop_file_dialog_probe",
            "desktop_message_box",
            "desktop_message_box_cancel",
            "desktop_message_box_probe",
            "desktop_panel_open",
            "desktop_panel_hello",
            "desktop_tools_fit_height",
            "desktop_panel_publish",
            "desktop_panel_focus",
            "desktop_panel_request",
            "desktop_panel_reply",
            "desktop_panel_close",
            "desktop_focus_main",
        ]),
    ))
    .expect("Unable to prepare desktop capabilities");
}
