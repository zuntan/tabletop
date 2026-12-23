//! OS confirmation boxes only. Document/file operations stay with the editor.
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::{
    atomic::{AtomicBool, AtomicIsize, Ordering},
    Arc, Mutex,
};
use tauri::{Emitter, Manager};

#[derive(Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Choice {
    value: String,
    label: String,
    #[serde(default)]
    #[cfg_attr(not(target_os = "linux"), allow(dead_code))] // GTK destructive-action styling
    danger: bool,
}
#[derive(Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Request {
    id: String,
    title: String,
    message: String,
    choices: Vec<Choice>,
    cancel: String,
}
impl Request {
    fn validate(&self) -> Result<(), String> {
        let text = |s: &str, max: usize| !s.is_empty() && s.len() <= max && !s.contains('\0');
        if !text(&self.id, 64)
            || !text(&self.title, 512)
            || !text(&self.message, 16000)
            || !(1..=3).contains(&self.choices.len())
            || !self.choices.iter().any(|c| c.value == self.cancel)
            || self
                .choices
                .iter()
                .any(|c| !text(&c.value, 64) || !text(&c.label, 512))
            || self
                .choices
                .iter()
                .map(|c| &c.value)
                .collect::<std::collections::HashSet<_>>()
                .len()
                != self.choices.len()
        {
            return Err("Invalid confirmation".into());
        }
        Ok(())
    }
    fn cancel_index(&self) -> usize {
        self.choices
            .iter()
            .position(|c| c.value == self.cancel)
            .unwrap()
    }
}
struct Active {
    owner: String,
    request: Request,
    cancelled: AtomicBool,
    #[cfg_attr(not(target_os = "windows"), allow(dead_code))]
    handle: AtomicIsize,
}
#[derive(Default)]
pub struct MessageBoxes(Mutex<Option<Arc<Active>>>);
fn permitted(window: &tauri::WebviewWindow) -> bool {
    window.label() == "main"
        || crate::preview::permitted(window)
        || window
            .app_handle()
            .state::<crate::panels::Panels>()
            .0
            .lock()
            .map(|p| p.values().any(|v| v.window_label == window.label()))
            .unwrap_or(false)
}
pub(crate) struct ModalLease {
    app: tauri::AppHandle,
    id: String,
    owner: String,
    peers: Vec<(String, bool)>,
}
impl ModalLease {
    pub(crate) fn acquire(window: &tauri::WebviewWindow, id: String) -> Result<Self, String> {
        let app = window.app_handle().clone();
        if app
            .state::<crate::shell::NativeModal>()
            .0
            .swap(true, Ordering::SeqCst)
        {
            return Err("A modal window is already open".into());
        }
        let mut lease = Self {
            app: app.clone(),
            id,
            owner: window.label().into(),
            peers: Vec::new(),
        };
        for (label, peer) in app.webview_windows() {
            let enabled = peer.is_enabled().map_err(|e| e.to_string())?;
            lease.peers.push((label, enabled));
            peer.set_enabled(false).map_err(|e| e.to_string())?;
        }
        Ok(lease)
    }
    pub(crate) fn announce(&self) -> Result<(), String> {
        self.app
            .emit(
                "desktop-message-box-state",
                json!({"id":self.id,"active":true}),
            )
            .map_err(|e| e.to_string())
    }
}
impl Drop for ModalLease {
    fn drop(&mut self) {
        if let Ok(mut state) = self.app.state::<MessageBoxes>().0.lock() {
            if state.as_ref().is_some_and(|v| v.request.id == self.id) {
                *state = None;
            }
        }
        for (label, enabled) in &self.peers {
            if let Some(peer) = self.app.get_webview_window(label) {
                let _ = peer.set_enabled(*enabled);
            }
        }
        self.app
            .state::<crate::shell::NativeModal>()
            .0
            .store(false, Ordering::SeqCst);
        let _ = self.app.emit(
            "desktop-message-box-state",
            json!({"id":self.id,"active":false}),
        );
        if let Some(peer) = self.app.get_webview_window(&self.owner) {
            let _ = peer.set_focus();
        }
    }
}
#[tauri::command]
pub async fn desktop_message_box(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    request: Request,
) -> Result<String, String> {
    if !permitted(&window) {
        return Err("Unexpected window".into());
    }
    request.validate()?;
    let active = Arc::new(Active {
        owner: window.label().into(),
        request,
        cancelled: AtomicBool::new(false),
        handle: AtomicIsize::new(0),
    });
    let lease = ModalLease::acquire(&window, active.request.id.clone())?;
    *app.state::<MessageBoxes>()
        .0
        .lock()
        .map_err(|_| "Confirmation state unavailable")? = Some(active.clone());
    lease.announce()?;
    let (peer, current) = (window.clone(), active.clone());
    let (send, receive) = tokio::sync::oneshot::channel();
    window
        .run_on_main_thread(move || {
            platform_show(&peer, current, send);
        })
        .map_err(|e| e.to_string())?;
    let result = receive
        .await
        .map_err(|_| "Confirmation closed unexpectedly".to_string())?;
    let result = if active.cancelled.load(Ordering::SeqCst) {
        Ok(active.request.cancel.clone())
    } else {
        result
    };
    drop(lease);
    result
}
#[tauri::command]
pub fn desktop_message_box_cancel(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    id: String,
) -> Result<(), String> {
    let state = app.state::<MessageBoxes>();
    let active = state
        .0
        .lock()
        .map_err(|_| "Confirmation state unavailable")?
        .clone();
    if let Some(active) = active {
        if active.owner != window.label() || active.request.id != id {
            return Err("Unexpected confirmation owner".into());
        }
        active.cancelled.store(true, Ordering::SeqCst);
        window
            .run_on_main_thread(move || platform_cancel(&active))
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(target_os = "linux")]
thread_local! {static GTK_BOX:std::cell::RefCell<Option<(String,gtk::MessageDialog)>>=const{std::cell::RefCell::new(None)};}
#[cfg(target_os = "linux")]
fn platform_show(
    window: &tauri::WebviewWindow,
    active: Arc<Active>,
    send: tokio::sync::oneshot::Sender<Result<String, String>>,
) {
    use gtk::prelude::*;
    if active.cancelled.load(Ordering::SeqCst) {
        let _ = send.send(Ok(active.request.cancel.clone()));
        return;
    }
    let parent = match window.gtk_window() {
        Ok(v) => v,
        Err(e) => {
            let _ = send.send(Err(e.to_string()));
            return;
        }
    };
    let request = active.request.clone();
    let dialog = gtk::MessageDialog::new(
        Some(&parent),
        gtk::DialogFlags::MODAL | gtk::DialogFlags::DESTROY_WITH_PARENT,
        gtk::MessageType::Question,
        gtk::ButtonsType::None,
        &request.message,
    );
    dialog.set_title(&request.title);
    dialog.set_use_markup(false);
    dialog.set_modal(true);
    for (i, choice) in request.choices.iter().enumerate() {
        let b = dialog.add_button(&choice.label, gtk::ResponseType::Other(i as u16));
        if choice.danger {
            b.style_context().add_class("destructive-action");
        }
    }
    let cancel = gtk::ResponseType::Other(request.cancel_index() as u16);
    dialog.set_default_response(cancel);
    let sender = std::rc::Rc::new(std::cell::RefCell::new(Some(send)));
    let destroyed_sender = sender.clone();
    let cancelled_value = active.request.cancel.clone();
    dialog.connect_destroy(move |_| {
        GTK_BOX.with(|slot| {
            slot.borrow_mut().take();
        });
        if let Some(send) = destroyed_sender.borrow_mut().take() {
            let _ = send.send(Ok(cancelled_value.clone()));
        }
    });
    dialog.connect_response(move |dialog, response| {
        let value = match response {
            gtk::ResponseType::Other(i) => request
                .choices
                .get(i as usize)
                .map(|c| c.value.clone())
                .unwrap_or_else(|| request.cancel.clone()),
            _ => request.cancel.clone(),
        };
        GTK_BOX.with(|slot| {
            slot.borrow_mut().take();
        });
        let send = sender.borrow_mut().take();
        // SAFETY: this owned top-level box is finished. No widget is accessed after destruction.
        unsafe {
            dialog.destroy();
        }
        if let Some(send) = send {
            let _ = send.send(Ok(value));
        }
    });
    GTK_BOX.with(|slot| *slot.borrow_mut() = Some((active.request.id.clone(), dialog.clone())));
    dialog.show_all();
    if let Some(button) = dialog.widget_for_response(cancel) {
        button.grab_focus();
    }
    dialog.present();
}
#[cfg(target_os = "linux")]
fn platform_cancel(active: &Active) {
    use gtk::prelude::*;
    let dialog = GTK_BOX.with(|slot| {
        slot.borrow()
            .as_ref()
            .filter(|(id, _)| id == &active.request.id)
            .map(|(_, d)| d.clone())
    });
    if let Some(dialog) = dialog {
        dialog.response(gtk::ResponseType::Cancel);
    }
}

#[cfg(target_os = "windows")]
fn platform_show(
    window: &tauri::WebviewWindow,
    active: Arc<Active>,
    send: tokio::sync::oneshot::Sender<Result<String, String>>,
) {
    use windows_sys::Win32::{
        Foundation::*,
        UI::{Controls::*, WindowsAndMessaging::*},
    };
    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(Some(0)).collect()
    }
    unsafe extern "system" fn callback(
        hwnd: HWND,
        msg: u32,
        _w: WPARAM,
        _l: LPARAM,
        data: isize,
    ) -> i32 {
        if msg == TDN_CREATED as u32 {
            let active = unsafe { &*(data as *const Active) };
            active.handle.store(hwnd as isize, Ordering::SeqCst);
            if active.cancelled.load(Ordering::SeqCst) {
                unsafe {
                    PostMessageW(hwnd, WM_CLOSE, 0, 0);
                }
            }
        }
        0
    }
    let result = (|| -> Result<String, String> {
        if active.cancelled.load(Ordering::SeqCst) {
            return Ok(active.request.cancel.clone());
        }
        let title = wide(&active.request.title);
        let message = wide(&active.request.message);
        let labels: Vec<_> = active
            .request
            .choices
            .iter()
            .map(|c| wide(&c.label))
            .collect();
        let buttons: Vec<_> = labels
            .iter()
            .enumerate()
            .map(|(i, s)| TASKDIALOG_BUTTON {
                nButtonID: 100 + i as i32,
                pszButtonText: s.as_ptr(),
            })
            .collect();
        let config = TASKDIALOGCONFIG {
            cbSize: std::mem::size_of::<TASKDIALOGCONFIG>() as u32,
            hwndParent: window.hwnd().map_err(|e| e.to_string())?.0 as _,
            dwFlags: TDF_ALLOW_DIALOG_CANCELLATION
                | TDF_POSITION_RELATIVE_TO_WINDOW
                | TDF_SIZE_TO_CONTENT,
            pszWindowTitle: title.as_ptr(),
            pszContent: message.as_ptr(),
            cButtons: buttons.len() as u32,
            pButtons: buttons.as_ptr(),
            nDefaultButton: 100 + active.request.cancel_index() as i32,
            pfCallback: Some(callback),
            lpCallbackData: Arc::as_ptr(&active) as isize,
            ..Default::default()
        };
        let mut answer = 0;
        let hr = unsafe {
            TaskDialogIndirect(
                &config,
                &mut answer,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            )
        };
        active.handle.store(0, Ordering::SeqCst);
        if hr < 0 {
            return Err(format!("Native confirmation failed: {hr:#x}"));
        }
        Ok(answer
            .checked_sub(100)
            .and_then(|i| active.request.choices.get(i as usize))
            .map(|c| c.value.clone())
            .unwrap_or_else(|| active.request.cancel.clone()))
    })();
    let _ = send.send(result);
}
#[cfg(target_os = "windows")]
fn platform_cancel(active: &Active) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{PostMessageW, WM_CLOSE};
    let hwnd = active.handle.load(Ordering::SeqCst);
    if hwnd != 0 {
        unsafe {
            PostMessageW(hwnd as _, WM_CLOSE, 0, 0);
        }
    }
}

#[cfg(target_os = "macos")]
fn platform_show(
    _window: &tauri::WebviewWindow,
    active: Arc<Active>,
    send: tokio::sync::oneshot::Sender<Result<String, String>>,
) {
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSAlert, NSButtonCell, NSModalPanelWindowLevel};
    use objc2_foundation::NSString;
    let result = (|| -> Result<String, String> {
        if active.cancelled.load(Ordering::SeqCst) {
            return Ok(active.request.cancel.clone());
        }
        let mtm = MainThreadMarker::new().ok_or("Not on the UI thread")?;
        let alert = NSAlert::new(mtm);
        alert.setMessageText(&NSString::from_str(&active.request.title));
        alert.setInformativeText(&NSString::from_str(&active.request.message));
        let mut cancel_button = None;
        for (i, c) in active.request.choices.iter().enumerate() {
            let b = alert.addButtonWithTitle(&NSString::from_str(&c.label));
            b.setKeyEquivalent(&NSString::from_str(if i == active.request.cancel_index() {
                "\u{1b}"
            } else {
                ""
            }));
            if i == active.request.cancel_index() {
                cancel_button = Some(b);
            }
        }
        if let Some(b) = cancel_button {
            if let Some(cell) = b.cell().and_then(|c| c.downcast::<NSButtonCell>().ok()) {
                alert.window().setDefaultButtonCell(Some(&cell));
            }
            alert.window().setInitialFirstResponder(Some(&b));
        }
        alert.window().setLevel(NSModalPanelWindowLevel);
        alert.window().orderFrontRegardless();
        let response = alert.runModal();
        Ok(response
            .checked_sub(1000)
            .and_then(|i| active.request.choices.get(i as usize))
            .map(|c| c.value.clone())
            .unwrap_or_else(|| active.request.cancel.clone()))
    })();
    let _ = send.send(result);
}
#[cfg(target_os = "macos")]
fn platform_cancel(_active: &Active) {
    use objc2::MainThreadMarker;
    use objc2_app_kit::NSApplication;
    if let Some(mtm) = MainThreadMarker::new() {
        NSApplication::sharedApplication(mtm).abortModal();
    }
}

/// Development-only inspection/activation of the REAL native GTK box. Never a mock.
#[tauri::command]
pub async fn desktop_message_box_probe(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    action: Option<String>,
) -> Result<Value, String> {
    if !cfg!(debug_assertions)
        || std::env::var("TAURI_WEBVIEW_AUTOMATION").as_deref() != Ok("true")
        || window.label() != "main"
    {
        return Err("Native confirmation inspection is disabled".into());
    }
    let active = app
        .state::<MessageBoxes>()
        .0
        .lock()
        .map_err(|_| "Confirmation state unavailable")?
        .clone();
    let Some(active) = active else {
        let peers = app
            .webview_windows()
            .into_iter()
            .map(|(id, w)| json!({"id":id,"enabled":w.is_enabled().unwrap_or(false)}))
            .collect::<Vec<_>>();
        return Ok(json!({"open":false,"peers":peers}));
    };
    let peers = app
        .webview_windows()
        .into_iter()
        .map(|(id, w)| json!({"id":id,"enabled":w.is_enabled().unwrap_or(false)}))
        .collect::<Vec<_>>();
    let (send, receive) = tokio::sync::oneshot::channel();
    window
        .run_on_main_thread(move || {
            let _ = send.send(platform_probe(&active, action).map(|mut v| {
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
fn platform_probe(active: &Active, action: Option<String>) -> Result<Value, String> {
    use gtk::prelude::*;
    let dialog = GTK_BOX.with(|slot| slot.borrow().as_ref().map(|(_, d)| d.clone()));
    let Some(dialog) = dialog else {
        return Ok(json!({"open":false}));
    };
    let cancel = dialog.widget_for_response(gtk::ResponseType::Other(
        active.request.cancel_index() as u16,
    ));
    let value = json!({"open":dialog.is_visible(),"title":dialog.title().map(|s|s.to_string()),"owner":active.owner,"id":active.request.id,"modal":dialog.is_modal(),"active":dialog.is_active(),"parented":dialog.transient_for().is_some(),"defaultCancel":cancel==dialog.default_widget(),"choices":active.request.choices.iter().map(|c|json!({"value":c.value,"label":c.label})).collect::<Vec<_>>()});
    if let Some(action) = action {
        if action == "default" {
            dialog.activate_default();
        } else if action == "escape" {
            dialog.emit_close();
        } else if action == "close" {
            dialog.close();
        } else {
            let i = active
                .request
                .choices
                .iter()
                .position(|c| c.value == action)
                .ok_or("Unknown native button")?;
            dialog
                .widget_for_response(gtk::ResponseType::Other(i as u16))
                .ok_or("Button missing")?
                .downcast::<gtk::Button>()
                .map_err(|_| "Not a native button")?
                .emit_clicked();
        }
    }
    Ok(value)
}
#[cfg(not(target_os = "linux"))]
fn platform_probe(_active: &Active, _action: Option<String>) -> Result<Value, String> {
    Err("Native inspection is currently Linux-only".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn validates_native_confirmations() {
        let mut r = Request {
            id: "request".into(),
            title: "Confirm".into(),
            message: "Unsaved".into(),
            choices: vec![
                Choice {
                    value: "discard".into(),
                    label: "Discard".into(),
                    danger: true,
                },
                Choice {
                    value: "cancel".into(),
                    label: "Cancel".into(),
                    danger: false,
                },
            ],
            cancel: "cancel".into(),
        };
        assert!(r.validate().is_ok());
        assert_eq!(r.cancel_index(), 1);
        r.choices.push(r.choices[0].clone());
        assert!(r.validate().is_err());
        r.choices.pop();
        r.cancel = "missing".into();
        assert!(r.validate().is_err());
    }
}
