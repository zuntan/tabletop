//! Native decorations for floating controls only. Editing and panel layout stay shared.
use tauri::{AppHandle, WebviewWindow, WebviewWindowBuilder, Wry};

type Builder<'a> = WebviewWindowBuilder<'a, Wry, AppHandle>;

pub fn prepare(builder: Builder<'_>) -> Builder<'_> {
    // Configure before the first map/show; GTK type hints must precede mapping.
    let builder = builder.visible(false).focused(false);
    #[cfg(any(target_os = "linux", target_os = "windows"))]
    let builder = builder
        .minimizable(false)
        .maximizable(false)
        .skip_taskbar(true);
    builder
}

pub async fn configure(window: &WebviewWindow) -> Result<&'static str, String> {
    let peer = window.clone();
    let (send, receive) = tokio::sync::oneshot::channel();
    window
        .run_on_main_thread(move || {
            let _ = send.send(platform(&peer));
        })
        .map_err(|error| error.to_string())?;
    receive
        .await
        .map_err(|_| "Panel frame initialization was interrupted".to_string())?
}

#[cfg(target_os = "linux")]
fn platform(window: &WebviewWindow) -> Result<&'static str, String> {
    use gtk::prelude::*;
    let peer = window.gtk_window().map_err(|error| error.to_string())?;
    peer.set_type_hint(gtk::gdk::WindowTypeHint::Utility);
    peer.set_skip_taskbar_hint(true);
    peer.set_skip_pager_hint(true);
    if peer.type_hint() != gtk::gdk::WindowTypeHint::Utility {
        return Err("The floating window did not accept its Utility type hint".into());
    }
    // Utility is a WM hint, not a promise about title-bar pixel height on every desktop.
    Ok("gtk-utility")
}

#[cfg(target_os = "windows")]
fn platform(window: &WebviewWindow) -> Result<&'static str, String> {
    use windows_sys::Win32::{
        Foundation::{GetLastError, SetLastError},
        UI::WindowsAndMessaging::{
            GetWindowLongPtrW, SetWindowLongPtrW, SetWindowPos, GWL_EXSTYLE, SWP_FRAMECHANGED,
            SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, WS_EX_APPWINDOW,
            WS_EX_TOOLWINDOW,
        },
    };
    let hwnd = window.hwnd().map_err(|error| error.to_string())?.0 as _;
    // SAFETY: this is Tauri's live HWND, used synchronously on its GUI thread.
    // Preserve other styles, ownership, activation and z-order.
    unsafe {
        SetLastError(0);
        let old = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as isize;
        if old == 0 && GetLastError() != 0 {
            return Err(std::io::Error::last_os_error().to_string());
        }
        let style = (old | WS_EX_TOOLWINDOW as isize) & !(WS_EX_APPWINDOW as isize);
        SetLastError(0);
        if SetWindowLongPtrW(hwnd, GWL_EXSTYLE, style as _) == 0 && GetLastError() != 0 {
            return Err(std::io::Error::last_os_error().to_string());
        }
        if SetWindowPos(
            hwnd,
            std::ptr::null_mut(),
            0,
            0,
            0,
            0,
            SWP_FRAMECHANGED | SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER,
        ) == 0
        {
            return Err(std::io::Error::last_os_error().to_string());
        }
        if GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as isize & WS_EX_TOOLWINDOW as isize == 0 {
            return Err("The floating window did not retain its tool-window style".into());
        }
    }
    Ok("windows-tool")
}

#[cfg(target_os = "macos")]
fn platform(_window: &WebviewWindow) -> Result<&'static str, String> {
    // NSPanel/utilityWindow is a design candidate, not a verified conversion of Tauri's NSWindow.
    // Keep the regular native window until that integration can be tested on a Mac.
    Ok("macos-standard-unverified")
}

#[cfg(not(any(target_os = "linux", target_os = "windows", target_os = "macos")))]
fn platform(_window: &WebviewWindow) -> Result<&'static str, String> {
    Ok("standard")
}
