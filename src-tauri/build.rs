fn main() {
    build_catalogs();
    #[cfg(feature = "desktop")]
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "desktop_preview_upload",
            "desktop_preview_read",
            "desktop_preview_save",
            "desktop_preview_external",
            "desktop_preview_close",
            "desktop_open_url",
            "desktop_popup",
            "desktop_modal_data",
            "desktop_modal_finish",
            "desktop_modal_preview",
            "agent_listen",
            "agent_network",
            "agent_certificate",
            "agent_reply",
            "agent_disconnect",
            "agent_editor_reply",
            "agent_take",
            "agent_check",
            "agent_transfer",
            "agent_expired",
            "desktop_popup_probe",
            "desktop_config",
            "desktop_config_change",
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

// Keep the standalone MCP executable independent of Node, the working directory
// and the GUI bundle. Preserve the order of the browser's prop palette.
fn build_catalogs() {
    use serde_json::{json, Value};
    use std::{env, fs, path::PathBuf};
    fn read(path: &str) -> String {
        println!("cargo:rerun-if-changed={path}");
        fs::read_to_string(path).unwrap_or_else(|e| panic!("{path}: {e}"))
    }
    fn data(path: &str) -> Value {
        serde_json::from_str(&read(path)).unwrap()
    }
    let out = PathBuf::from(env::var_os("OUT_DIR").unwrap());
    let catalog = data("../src/stamp-catalog.json");
    let descriptions = data("../src/stamp-descriptions.json");
    let stamp = |item: &Value| {
        let mut value = item.clone();
        value
            .as_object_mut()
            .unwrap()
            .extend(catalog["appearance"].as_object().unwrap().clone());
        value
    };
    let mut patterns = Vec::new();
    for item in catalog["patterns"].as_array().unwrap() {
        let mut pattern = stamp(item);
        let id = item["id"].as_str().unwrap();
        pattern["style"] = json!(descriptions[id].as_str().unwrap());
        pattern["supplementaryText"] = json!("Lower text area (optional arbitrary string)");
        patterns.push(pattern);
    }
    let mut fallback = stamp(&catalog["fallback"]);
    fallback["caption"] = json!("Unknown ID fallback");
    fallback["style"] = json!("Internal replacement seal without main lettering");
    fallback["internalOnly"] = json!(true);
    fallback["preservesUnknownId"] = json!(true);
    fs::write(
        out.join("stamps.json"),
        json!({ "patterns": patterns, "fallback": fallback }).to_string(),
    )
    .unwrap();

    let props = data("../src/prop-catalog.json");
    let english = data("../src/i18n/en/props.json");
    let mut presets = Vec::new();
    let mut sources = json!({});
    for (id, item) in props.as_object().unwrap() {
        let mut preset = item.clone();
        let file = preset.as_object_mut().unwrap().remove("filename").unwrap();
        preset["id"] = json!(id);
        for key in ["name", "description"] {
            preset[key] = json!(english["presets"][id][key].as_str().unwrap());
        }
        presets.push(preset.clone());
        preset["svg"] = json!(read(&format!("../public/props/{}", file.as_str().unwrap())));
        sources[id] = preset;
    }
    fs::write(
        out.join("props.json"),
        json!({"presets": presets}).to_string(),
    )
    .unwrap();
    fs::write(out.join("prop-sources.json"), sources.to_string()).unwrap();
}
