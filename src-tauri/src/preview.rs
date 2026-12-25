//! Immutable export snapshots. Preview windows can access only their own generated output.
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
    time::Instant,
};
use tauri::Manager;
const CHUNK: usize = 1_000_000;
const MAX: usize = 128_000_000;
const TOTAL: usize = 256_000_000;
struct Preview {
    title: String,
    format: String,
    revision: u64,
    size: usize,
    png_size: usize,
    bytes: Arc<Vec<u8>>,
    png: Arc<Vec<u8>>,
    ready: bool,
    language: String,
    touched: Instant,
}
#[derive(Default)]
pub struct Previews {
    entries: Mutex<HashMap<String, Preview>>,
    temporary: Mutex<Vec<std::path::PathBuf>>,
    grants: Mutex<HashMap<String, SaveGrant>>,
}
struct SaveGrant {
    token: String,
    target: crate::desktop_files::ExportTarget,
    touched: Instant,
}
#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "camelCase", deny_unknown_fields)]
pub enum Upload {
    Begin {
        id: String,
        title: String,
        format: String,
        revision: u64,
        size: usize,
        png_size: usize,
    },
    Write {
        id: String,
        image: bool,
        data: String,
    },
    Open {
        id: String,
        language: String,
    },
    Abort {
        id: String,
    },
}
fn image_mime(format: &str) -> &'static str {
    match format {
        "svg" => "image/svg+xml",
        "jpg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        _ => "image/png",
    }
}
fn valid_bytes(format: &str, b: &[u8]) -> bool {
    match format {
        "pdf" => b.starts_with(b"%PDF-"),
        "png" => b.starts_with(b"\x89PNG\r\n\x1a\n"),
        "jpg" => b.starts_with(&[0xff, 0xd8, 0xff]),
        "gif" => b.starts_with(b"GIF87a") || b.starts_with(b"GIF89a"),
        "webp" => b.starts_with(b"RIFF") && b.get(8..12) == Some(b"WEBP"),
        "svg" => std::str::from_utf8(b).is_ok_and(|s| {
            s.trim_start_matches('\u{feff}')
                .trim_start()
                .starts_with("<")
                && s.contains("<svg")
        }),
        _ => false,
    }
}
fn label(id: &str) -> Result<String, String> {
    if id.len() != 36
        || !id.bytes().enumerate().all(|(i, b)| {
            if [8, 13, 18, 23].contains(&i) {
                b == b'-'
            } else {
                b.is_ascii_hexdigit()
            }
        })
    {
        return Err("Invalid preview ID".into());
    }
    Ok(format!("preview-{id}"))
}
pub fn permitted(window: &tauri::WebviewWindow) -> bool {
    window
        .app_handle()
        .state::<Previews>()
        .entries
        .lock()
        .map(|m| m.get(window.label()).is_some_and(|p| p.ready))
        .unwrap_or(false)
}
pub fn chooser_allowed(window: &tauri::WebviewWindow, kind: &str, extension: &str) -> bool {
    kind == "save"
        && window
            .app_handle()
            .state::<Previews>()
            .entries
            .lock()
            .map(|m| {
                m.get(window.label())
                    .is_some_and(|p| p.ready && p.format == extension)
            })
            .unwrap_or(false)
}
fn available(window: &tauri::WebviewWindow) -> Result<(), String> {
    if window
        .state::<crate::shell::NativeModal>()
        .0
        .load(std::sync::atomic::Ordering::SeqCst)
    {
        Err("A modal window is open".into())
    } else {
        Ok(())
    }
}
#[tauri::command]
pub async fn desktop_preview_upload(
    window: tauri::WebviewWindow,
    operation: Upload,
) -> Result<Value, String> {
    if window.label() != "main" {
        return Err("Unexpected window".into());
    }
    if !matches!(&operation, Upload::Abort { .. }) {
        available(&window)?;
    }
    let app = window.app_handle().clone();
    let state = app.state::<Previews>();
    match operation {
        Upload::Begin {
            id,
            title,
            format,
            revision,
            size,
            png_size,
        } => {
            let name = label(&id)?;
            if !["pdf", "png", "jpg", "gif", "webp", "svg"].contains(&format.as_str())
                || title.len() > 512
                || title.contains('\0')
                || size == 0
                || size > MAX
                || png_size > MAX
                || format == "pdf" && png_size == 0
                || format != "pdf" && png_size != 0
            {
                return Err("Invalid preview metadata".into());
            }
            let mut entries = state
                .entries
                .lock()
                .map_err(|_| "Preview state unavailable")?;
            entries.retain(|_, p| p.ready || p.touched.elapsed().as_secs() < 300);
            if entries.contains_key(&name)
                || entries.values().map(|p| p.size + p.png_size).sum::<usize>() + size + png_size
                    > TOTAL
            {
                return Err("Close an existing preview before creating another".into());
            }
            entries.insert(
                name,
                Preview {
                    title,
                    format,
                    revision,
                    size,
                    png_size,
                    bytes: Arc::new(Vec::new()),
                    png: Arc::new(Vec::new()),
                    ready: false,
                    language: "en".into(),
                    touched: Instant::now(),
                },
            );
            Ok(json!({}))
        }
        Upload::Write { id, image, data } => {
            let name = label(&id)?;
            if data.len() > 1_333_336 {
                return Err("Preview chunk too large".into());
            }
            let bytes = STANDARD.decode(data).map_err(|e| e.to_string())?;
            if bytes.is_empty() || bytes.len() > CHUNK {
                return Err("Invalid preview chunk".into());
            }
            let mut entries = state
                .entries
                .lock()
                .map_err(|_| "Preview state unavailable")?;
            let p = entries
                .get_mut(&name)
                .filter(|p| !p.ready)
                .ok_or("Preview no longer available")?;
            let limit = if image { p.png_size } else { p.size };
            let target = if image { &mut p.png } else { &mut p.bytes };
            if target.len() + bytes.len() > limit {
                return Err("Preview exceeds declared size".into());
            }
            Arc::get_mut(target)
                .ok_or("Preview is in use")?
                .extend(bytes);
            p.touched = Instant::now();
            Ok(json!({}))
        }
        Upload::Abort { id } => {
            let name = label(&id)?;
            let mut entries = state
                .entries
                .lock()
                .map_err(|_| "Preview state unavailable")?;
            if entries.get(&name).is_some_and(|p| !p.ready) {
                entries.remove(&name);
            }
            Ok(json!({}))
        }
        Upload::Open { id, language } => {
            let name = label(&id)?;
            let title = {
                let mut entries = state
                    .entries
                    .lock()
                    .map_err(|_| "Preview state unavailable")?;
                let p = entries
                    .get_mut(&name)
                    .filter(|p| !p.ready)
                    .ok_or("Preview no longer available")?;
                if p.bytes.len() != p.size
                    || p.png.len() != p.png_size
                    || !valid_bytes(&p.format, &p.bytes)
                    || p.format == "pdf" && !p.png.starts_with(b"\x89PNG\r\n\x1a\n")
                {
                    return Err("Incomplete preview data".into());
                }
                p.ready = true;
                format!(
                    "{} — {} · r{}",
                    p.title,
                    p.format.to_uppercase(),
                    p.revision
                )
            };
            let language = if language == "ja" { "ja" } else { "en" };
            if let Some(p) = state
                .entries
                .lock()
                .map_err(|_| "Preview state unavailable")?
                .get_mut(&name)
            {
                p.language = language.into();
            }
            let result = tauri::WebviewWindowBuilder::new(
                &app,
                &name,
                tauri::WebviewUrl::App(format!("preview.html?language={language}").into()),
            )
            .browser_accelerator_keys(false)
            .title(title)
            .visible(false)
            .inner_size(960.0, 720.0)
            .min_inner_size(360.0, 240.0)
            .enable_clipboard_access()
            .build();
            let peer = match result {
                Ok(peer) => peer,
                Err(e) => {
                    state
                        .entries
                        .lock()
                        .map_err(|_| "Preview state unavailable")?
                        .remove(&name);
                    return Err(e.to_string());
                }
            };
            if let Err(e) = available(&window).and_then(|_| peer.show().map_err(|e| e.to_string()))
            {
                let _ = peer.destroy();
                state
                    .entries
                    .lock()
                    .map_err(|_| "Preview state unavailable")?
                    .remove(&name);
                return Err(e);
            }
            let _ = peer.set_focus();
            Ok(json!({}))
        }
    }
}
#[tauri::command]
pub fn desktop_preview_read(window: tauri::WebviewWindow, offset: usize) -> Result<Value, String> {
    let entries = window.state::<Previews>();
    let m = entries
        .entries
        .lock()
        .map_err(|_| "Preview state unavailable")?;
    let p = m
        .get(window.label())
        .filter(|p| p.ready)
        .ok_or("Unexpected window")?;
    let png = if p.format != "pdf" { &p.bytes } else { &p.png };
    if offset >= png.len() || !offset.is_multiple_of(CHUNK) {
        return Err("Invalid preview offset".into());
    }
    Ok(
        json!({"title":p.title,"format":p.format,"revision":p.revision,"size":png.len(),"mime":image_mime(&p.format),"data":STANDARD.encode(&png[offset..(offset+CHUNK).min(png.len())])}),
    )
}
fn output(window: &tauri::WebviewWindow) -> Result<(Arc<Vec<u8>>, String), String> {
    available(window)?;
    let state = window.state::<Previews>();
    let m = state
        .entries
        .lock()
        .map_err(|_| "Preview state unavailable")?;
    let p = m
        .get(window.label())
        .filter(|p| p.ready)
        .ok_or("Unexpected window")?;
    Ok((p.bytes.clone(), p.format.clone()))
}
/// The native chooser owns both destination selection and overwrite approval.
/// A preview renderer can consume one grant for its own immutable bytes, not nominate a path.
pub(crate) async fn grant_save(
    window: &tauri::WebviewWindow,
    path: &str,
    native_confirmed: bool,
) -> Result<Option<Value>, String> {
    let (_, ext) = output(window)?;
    let target = crate::desktop_files::prepare_export_target(path, &ext)?;
    // Only one outstanding selection per window; replacement invalidates the previous grant.
    window
        .state::<Previews>()
        .grants
        .lock()
        .map_err(|_| "Preview state unavailable")?
        .remove(window.label());
    if target.exists() && !native_confirmed {
        let ja = window
            .state::<Previews>()
            .entries
            .lock()
            .map_err(|_| "Preview state unavailable")?
            .get(window.label())
            .is_some_and(|p| p.language == "ja");
        let request=serde_json::from_value(json!({"id":format!("export-{}",window.label()),"title":if ja{"上書きの確認"}else{"Confirm overwrite"},"message":format!("{}\n{}",if ja{"このファイルを上書きしますか？"}else{"Overwrite this file?"},target.path()),"cancel":"cancel","choices":[{"value":"overwrite","label":if ja{"上書き"}else{"Overwrite"},"danger":true},{"value":"cancel","label":if ja{"キャンセル"}else{"Cancel"}}]})).map_err(|e|e.to_string())?;
        let choice = crate::message_box::desktop_message_box(
            window.clone(),
            window.app_handle().clone(),
            request,
        )
        .await?;
        if choice != "overwrite" {
            return Ok(None);
        }
    }
    let path = target.path();
    // A monotonically increasing native sequence is sufficient: the token is owner-bound,
    // consumed once and never accepted from another window.
    static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);
    let token = format!(
        "{}-{}",
        window.label(),
        NEXT.fetch_add(1, std::sync::atomic::Ordering::SeqCst)
    );
    window
        .state::<Previews>()
        .grants
        .lock()
        .map_err(|_| "Preview state unavailable")?
        .insert(
            window.label().into(),
            SaveGrant {
                token: token.clone(),
                target,
                touched: Instant::now(),
            },
        );
    Ok(Some(json!({"path":path,"grant":token})))
}
#[tauri::command]
pub async fn desktop_preview_save(
    window: tauri::WebviewWindow,
    grant: String,
) -> Result<String, String> {
    let (bytes, _) = output(&window)?;
    let selected = {
        let state = window.state::<Previews>();
        let mut grants = state
            .grants
            .lock()
            .map_err(|_| "Preview state unavailable")?;
        if !grants
            .get(window.label())
            .is_some_and(|g| g.token == grant && g.touched.elapsed().as_secs() < 300)
        {
            return Err("No matching native save approval".into());
        }
        grants.remove(window.label()).unwrap()
    };
    tauri::async_runtime::spawn_blocking(move || {
        crate::desktop_files::save_export_target(selected.target, &bytes)
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
pub async fn desktop_preview_external(window: tauri::WebviewWindow) -> Result<(), String> {
    let (bytes, ext) = output(&window)?;
    let dir = std::env::temp_dir().join(format!(
        "tabletop-export-{}-{}",
        std::process::id(),
        window.label()
    ));
    let owner = window.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let exists = owner
            .state::<Previews>()
            .temporary
            .lock()
            .map_err(|_| "Preview state unavailable")?
            .contains(&dir);
        if !exists {
            std::fs::create_dir(&dir).map_err(|e| e.to_string())?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o700))
                    .map_err(|e| e.to_string())?;
            }
            owner
                .state::<Previews>()
                .temporary
                .lock()
                .map_err(|_| "Preview state unavailable")?
                .push(dir.clone());
        }
        let path = dir.join(format!("Tabletop.{ext}"));
        crate::desktop_files::save_export(
            path.to_str().ok_or("Invalid temporary path")?,
            &ext,
            true,
            &bytes,
        )?;
        open_external(&window, &path)
    })
    .await
    .map_err(|e| e.to_string())?
}
fn open_external(window: &tauri::WebviewWindow, path: &std::path::Path) -> Result<(), String> {
    crate::external::launch(window, path.as_os_str())
}
#[tauri::command]
pub fn desktop_preview_close(window: tauri::WebviewWindow) -> Result<(), String> {
    if !permitted(&window) {
        return Err("Unexpected window".into());
    }
    available(&window)?;
    window.close().map_err(|e| e.to_string())
}
pub fn window_event(window: &tauri::Window, event: &tauri::WindowEvent) {
    if !window.label().starts_with("preview-") {
        return;
    }
    match event {
        tauri::WindowEvent::Destroyed => {
            if let Ok(mut m) = window.state::<Previews>().grants.lock() {
                m.remove(window.label());
            }
            if let Ok(mut m) = window.state::<Previews>().entries.lock() {
                m.remove(window.label());
            }
        }
        tauri::WindowEvent::CloseRequested { api, .. }
            if window
                .state::<crate::shell::NativeModal>()
                .0
                .load(std::sync::atomic::Ordering::SeqCst) =>
        {
            api.prevent_close();
        }
        _ => {}
    }
}
pub fn cleanup(app: &tauri::AppHandle) {
    if let Ok(paths) = app.state::<Previews>().temporary.lock() {
        for path in paths.iter() {
            let _ = std::fs::remove_dir_all(path);
        }
    }
}
