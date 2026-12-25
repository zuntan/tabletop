use tauri::Manager;
/// Pass a literal file path or validated HTTP(S) URL to the OS association handler.
pub fn launch(_window: &tauri::WebviewWindow, target: &std::ffi::OsStr) -> Result<(), String> {
    #[cfg(target_os = "linux")]
    let command = "xdg-open";
    #[cfg(target_os = "macos")]
    let command = "open";
    #[cfg(any(target_os = "linux", target_os = "macos"))]
    {
        use tauri::Emitter;
        let mut child = std::process::Command::new(command)
            .arg(target)
            .spawn()
            .map_err(|e| e.to_string())?;
        let app = _window.app_handle().clone();
        let owner = _window.label().to_string();
        tauri::async_runtime::spawn_blocking(move || {
            if !child.wait().is_ok_and(|s| s.success()) {
                let _ = app.emit_to(&owner, "desktop-external-failed", ());
            }
        });
        Ok(())
    }
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::ffi::OsStrExt;
        let target: Vec<u16> = target.encode_wide().chain(Some(0)).collect();
        let verb: Vec<u16> = "open".encode_utf16().chain(Some(0)).collect();
        let result = unsafe {
            windows_sys::Win32::UI::Shell::ShellExecuteW(
                std::ptr::null_mut(),
                verb.as_ptr(),
                target.as_ptr(),
                std::ptr::null(),
                std::ptr::null(),
                1,
            )
        };
        if result as isize <= 32 {
            Err("Could not open the default application".into())
        } else {
            Ok(())
        }
    }
}
fn validate_url(value: &str) -> Result<String, String> {
    if value.len() > 4096 || value.contains('\0') {
        return Err("Invalid URL".into());
    }
    let url = tauri::Url::parse(value).map_err(|_| "Invalid URL")?;
    if !["http", "https"].contains(&url.scheme()) || url.host_str().is_none() {
        return Err("Only HTTP(S) URLs can be opened in a browser".into());
    }
    Ok(url.to_string())
}
#[tauri::command]
pub async fn desktop_open_url(window: tauri::WebviewWindow, url: String) -> Result<(), String> {
    let permitted = window.label() == "main"
        || window.label() == "ai-management"
        || window
            .state::<crate::panels::Panels>()
            .0
            .lock()
            .map(|p| p.values().any(|v| v.window_label == window.label()))
            .unwrap_or(false);
    if !permitted {
        return Err("Unexpected window".into());
    }
    if window.label() != "ai-management"
        && window
            .state::<crate::shell::NativeModal>()
            .0
            .load(std::sync::atomic::Ordering::SeqCst)
    {
        return Err("A modal window is open".into());
    }
    let url = validate_url(&url)?;
    tauri::async_runtime::spawn_blocking(move || launch(&window, std::ffi::OsStr::new(&url)))
        .await
        .map_err(|e| e.to_string())?
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn browser_urls_are_http_only() {
        assert_eq!(
            validate_url("https://example.com/a?b=1#c").unwrap(),
            "https://example.com/a?b=1#c"
        );
        for s in [
            "javascript:alert(1)",
            "file:///tmp/a",
            "data:text/html,hello",
            "https://a/\0",
        ] {
            assert!(validate_url(s).is_err());
        }
    }
}
