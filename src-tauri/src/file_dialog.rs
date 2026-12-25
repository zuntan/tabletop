use serde::Deserialize;
use serde_json::{json, Value};
use tauri::Manager;
#[derive(Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Request {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub suggested: String,
    pub accept: String,
    pub cancel: String,
    pub extension: Option<String>,
    #[serde(default, rename = "tabletopOnly")]
    pub tabletop_only: bool,
}
#[tauri::command]
pub async fn desktop_file_choose(
    window: tauri::WebviewWindow,
    request: Request,
) -> Result<Option<Value>, String> {
    let extension = request.extension.as_deref().unwrap_or("tabletop");
    if (window.label() != "main"
        && !crate::preview::chooser_allowed(&window, &request.kind, extension))
        || !["tabletop", "png", "pdf", "svg", "jpg", "gif", "webp"].contains(&extension)
        || !matches!(request.kind.as_str(), "save" | "open")
        || [
            &request.id,
            &request.title,
            &request.accept,
            &request.cancel,
        ]
        .iter()
        .any(|s| s.is_empty() || s.len() > 1024 || s.contains('\0'))
        || request.suggested.len() > 4096
        || request.suggested.contains('\0')
    {
        return Err("Invalid file chooser request".into());
    }
    if request.tabletop_only
        && (window.label() != "main" || request.kind != "open" || extension != "tabletop")
    {
        return Err("Invalid desk-link chooser".into());
    }
    let lease = crate::message_box::ModalLease::acquire(&window, request.id.clone())?;
    lease.announce()?;
    let peer = window.clone();
    let (send, receive) = tokio::sync::oneshot::channel();
    let kind = request.kind.clone();
    let extension = extension.to_string();
    window
        .run_on_main_thread(move || platform_show(&peer, request, send))
        .map_err(|e| e.to_string())?;
    let path = receive
        .await
        .map_err(|_| "File chooser closed unexpectedly")??;
    drop(lease);
    let Some(path) = path else { return Ok(None) };
    let path = if kind == "save" && path.extension().is_none() {
        path.with_extension(&extension)
    } else {
        path
    };
    let path = path.to_str().ok_or("The file path is not valid Unicode")?;
    let native_confirmed =
        cfg!(target_os = "macos") && kind == "save" && std::path::Path::new(path).is_file();
    if window.label() != "main" {
        return crate::preview::grant_save(&window, path, native_confirmed).await;
    }
    let disk_version = if native_confirmed {
        let file = crate::file_common::fingerprint(std::path::Path::new(path))?;
        Some(crate::file_common::disk_version(file.as_ref()))
    } else {
        None
    };
    Ok(Some(
        json!({"path":path,"overwriteConfirmed":native_confirmed,"diskVersion":disk_version}),
    ))
}
#[cfg(target_os = "linux")]
thread_local! {static GTK_CHOOSER:std::cell::RefCell<Option<gtk::FileChooserDialog>>=const{std::cell::RefCell::new(None)};}
#[cfg(target_os = "linux")]
fn platform_show(
    window: &tauri::WebviewWindow,
    r: Request,
    send: tokio::sync::oneshot::Sender<Result<Option<std::path::PathBuf>, String>>,
) {
    use gtk::prelude::*;
    let parent = match window.gtk_window() {
        Ok(p) => p,
        Err(e) => {
            let _ = send.send(Err(e.to_string()));
            return;
        }
    };
    let save = r.kind == "save";
    let d = gtk::FileChooserDialog::new(
        Some(&r.title),
        Some(&parent),
        if save {
            gtk::FileChooserAction::Save
        } else {
            gtk::FileChooserAction::Open
        },
    );
    d.set_modal(true);
    d.set_destroy_with_parent(true);
    d.add_button(&r.cancel, gtk::ResponseType::Cancel);
    d.add_button(&r.accept, gtk::ResponseType::Accept);
    d.set_default_response(gtk::ResponseType::Accept);
    d.set_do_overwrite_confirmation(false);
    let filter = gtk::FileFilter::new();
    let extension = r.extension.as_deref().unwrap_or("tabletop");
    filter.set_name(Some(&format!(
        "{} (*.{extension})",
        extension.to_uppercase()
    )));
    filter.add_pattern(&format!("*.{extension}"));
    if extension == "tabletop" && !r.tabletop_only {
        filter.add_pattern("*.zip");
    }
    d.add_filter(filter);
    let suggested = std::path::Path::new(&r.suggested);
    if save {
        if suggested.is_absolute() {
            if let Some(p) = suggested.parent() {
                d.set_current_folder(p);
            }
        }
        d.set_current_name(
            suggested
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("Untitled.tabletop"),
        );
    } else if suggested.is_file() {
        d.set_filename(suggested);
    }
    let sender = std::rc::Rc::new(std::cell::RefCell::new(Some(send)));
    let destroyed = sender.clone();
    d.connect_destroy(move |_| {
        GTK_CHOOSER.with(|s| {
            s.borrow_mut().take();
        });
        if let Some(send) = destroyed.borrow_mut().take() {
            let _ = send.send(Ok(None));
        }
    });
    d.connect_response(move |d, response| {
        let path = if response == gtk::ResponseType::Accept {
            d.filename()
        } else {
            None
        };
        let send = sender.borrow_mut().take();
        GTK_CHOOSER.with(|s| {
            s.borrow_mut().take();
        });
        unsafe {
            d.destroy();
        }
        if let Some(send) = send {
            let _ = send.send(Ok(path));
        }
    });
    GTK_CHOOSER.with(|s| *s.borrow_mut() = Some(d.clone()));
    d.show_all();
    d.present();
}
#[cfg(target_os = "windows")]
fn platform_show(
    window: &tauri::WebviewWindow,
    r: Request,
    send: tokio::sync::oneshot::Sender<Result<Option<std::path::PathBuf>, String>>,
) {
    use windows_sys::Win32::UI::Controls::Dialogs::*;
    let result = (|| {
        let wide = |s: &str| s.encode_utf16().chain(Some(0)).collect::<Vec<_>>();
        let mut filename = vec![0u16; 32768];
        let initial = wide(&r.suggested);
        if initial.len() < filename.len() {
            filename[..initial.len()].copy_from_slice(&initial);
        }
        let title = wide(&r.title);
        let extension = r.extension.as_deref().unwrap_or("tabletop");
        let patterns = if extension == "tabletop" && !r.tabletop_only {
            "*.tabletop;*.zip".to_string()
        } else {
            format!("*.{extension}")
        };
        let filter = wide(&format!("{}\0{patterns}\0", extension.to_uppercase()));
        let ext = wide(extension);
        let mut config = OPENFILENAMEW {
            lStructSize: std::mem::size_of::<OPENFILENAMEW>() as u32,
            hwndOwner: window.hwnd().map_err(|e| e.to_string())?.0 as _,
            lpstrFilter: filter.as_ptr(),
            lpstrFile: filename.as_mut_ptr(),
            nMaxFile: filename.len() as u32,
            lpstrTitle: title.as_ptr(),
            lpstrDefExt: ext.as_ptr(),
            Flags: OFN_EXPLORER
                | OFN_NOCHANGEDIR
                | OFN_PATHMUSTEXIST
                | if r.kind == "open" {
                    OFN_FILEMUSTEXIST
                } else {
                    0
                },
            ..Default::default()
        };
        let accepted = unsafe {
            if r.kind == "save" {
                GetSaveFileNameW(&mut config)
            } else {
                GetOpenFileNameW(&mut config)
            }
        };
        if accepted == 0 {
            let e = unsafe { CommDlgExtendedError() };
            return if e == 0 {
                Ok(None)
            } else {
                Err(format!("File chooser failed: {e:#x}"))
            };
        }
        use std::os::windows::ffi::OsStringExt;
        let len = filename
            .iter()
            .position(|v| *v == 0)
            .unwrap_or(filename.len());
        Ok(Some(std::path::PathBuf::from(
            std::ffi::OsString::from_wide(&filename[..len]),
        )))
    })();
    let _ = send.send(result);
}
#[cfg(target_os = "macos")]
fn platform_show(
    _window: &tauri::WebviewWindow,
    r: Request,
    send: tokio::sync::oneshot::Sender<Result<Option<std::path::PathBuf>, String>>,
) {
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSOpenPanel, NSSavePanel};
    use objc2_foundation::{NSArray, NSString, NSURL};
    let result = (|| {
        let mtm = MainThreadMarker::new().ok_or("Not on the UI thread")?;
        let holder;
        if r.kind == "open" {
            let p = NSOpenPanel::openPanel(mtm);
            p.setAllowsMultipleSelection(false);
            p.setCanChooseDirectories(false);
            p.setCanChooseFiles(true);
            holder = p.into_super();
        } else {
            holder = NSSavePanel::savePanel(mtm);
        }
        let panel = &holder;
        let extension = r.extension.as_deref().unwrap_or("tabletop");
        let mut allowed = vec![NSString::from_str(extension)];
        if extension == "tabletop" && !r.tabletop_only {
            allowed.push(NSString::from_str("zip"));
        }
        let types = NSArray::from_retained_slice(&allowed);
        #[allow(deprecated)]
        panel.setAllowedFileTypes(Some(&types));
        panel.setTitle(Some(&NSString::from_str(&r.title)));
        panel.setPrompt(Some(&NSString::from_str(&r.accept)));
        let path = std::path::Path::new(&r.suggested);
        if let Some(parent) = path.parent().filter(|p| p.is_absolute()) {
            let url = NSURL::fileURLWithPath(&NSString::from_str(&parent.to_string_lossy()));
            panel.setDirectoryURL(Some(&url));
        }
        if let Some(name) = path.file_name() {
            panel.setNameFieldStringValue(&NSString::from_str(&name.to_string_lossy()));
        }
        if panel.runModal() != 1 {
            return Ok(None);
        }
        Ok(panel
            .URL()
            .and_then(|u| u.path())
            .map(|p| std::path::PathBuf::from(p.to_string())))
    })();
    let _ = send.send(result);
}
#[tauri::command]
pub async fn desktop_file_dialog_probe(
    window: tauri::WebviewWindow,
    action: Option<String>,
    path: Option<String>,
) -> Result<Value, String> {
    if !cfg!(debug_assertions)
        || std::env::var("TAURI_WEBVIEW_AUTOMATION").as_deref() != Ok("true")
        || window.label() != "main"
    {
        return Err("File chooser inspection is disabled".into());
    }
    let app = window.app_handle().clone();
    let peers = app
        .webview_windows()
        .into_iter()
        .map(|(id, w)| json!({"id":id,"enabled":w.is_enabled().unwrap_or(false)}))
        .collect::<Vec<_>>();
    let (send, receive) = tokio::sync::oneshot::channel();
    window
        .run_on_main_thread(move || {
            let _ = send.send(platform_probe(action, path).map(|mut v| {
                v["peers"] = json!(peers);
                v
            }));
        })
        .map_err(|e| e.to_string())?;
    receive
        .await
        .map_err(|_| "Inspection interrupted".to_string())?
}
#[cfg(target_os = "linux")]
fn platform_probe(action: Option<String>, path: Option<String>) -> Result<Value, String> {
    use gtk::prelude::*;
    let d = GTK_CHOOSER.with(|s| s.borrow().clone());
    let Some(d) = d else {
        return Ok(json!({"open":false}));
    };
    if let Some(path) = path {
        let path = std::path::Path::new(&path);
        if d.action() == gtk::FileChooserAction::Save {
            d.set_current_folder(path.parent().ok_or("Missing parent")?);
            d.set_current_name(
                path.file_name()
                    .and_then(|p| p.to_str())
                    .ok_or("Invalid name")?,
            );
        } else {
            d.set_filename(path);
        }
    }
    let result = json!({"open":d.is_visible(),"modal":d.is_modal(),"active":d.is_active(),"path":d.filename().map(|p|p.to_string_lossy().to_string()),"kind":if d.action()==gtk::FileChooserAction::Save{"save"}else{"open"}});
    if let Some(action) = action {
        match action.as_str() {
            "accept" => d.response(gtk::ResponseType::Accept),
            "cancel" => d.response(gtk::ResponseType::Cancel),
            _ => return Err("Unknown file chooser action".into()),
        }
    }
    Ok(result)
}
#[cfg(not(target_os = "linux"))]
fn platform_probe(_action: Option<String>, _path: Option<String>) -> Result<Value, String> {
    Err("Native file chooser inspection is currently Linux-only".into())
}
