//! Route App-menu, Cmd+Q and Dock termination through the same unsaved-desk flow.
//! Tao currently has no applicationShouldTerminate: implementation. Add that one
//! delegate method while retaining its window/event lifecycle implementation.
use objc2::{
    runtime::{AnyObject, Sel},
    sel, MainThreadMarker,
};
use objc2_app_kit::NSApplication;
use std::sync::OnceLock;
use tauri::{Emitter, Manager};
static APP: OnceLock<tauri::AppHandle> = OnceLock::new();
unsafe extern "C-unwind" fn should_terminate(
    _this: &AnyObject,
    _cmd: Sel,
    _sender: &AnyObject,
) -> usize {
    // NSTerminateCancel = 0, NSTerminateNow = 1 (NSUInteger).
    let Some(app) = APP.get() else { return 0 };
    if app
        .state::<crate::shell::NativeModal>()
        .0
        .load(std::sync::atomic::Ordering::SeqCst)
    {
        return 0;
    }
    if let Some(main) = app.get_webview_window("main") {
        if !crate::shell::editor_ready(app) {
            return 1;
        }
        let _ = main.emit("desktop-close-requested", ());
        0
    } else {
        1
    }
}
pub fn install(app: &tauri::AppHandle) -> Result<(), String> {
    let mtm = MainThreadMarker::new().ok_or("Quit guard must initialize on the main thread")?;
    let delegate = NSApplication::sharedApplication(mtm)
        .delegate()
        .ok_or("Missing application delegate")?;
    let object: &AnyObject = delegate.as_ref();
    let class = object.class();
    let selector = sel!(applicationShouldTerminate:);
    // Refuse an unknown upstream delegate contract rather than silently bypassing
    // this guard or replacing its implementation on a future Tao update.
    if class.instance_method(selector).is_some() {
        return Err("Application termination delegate changed; review the quit guard".into());
    }
    APP.set(app.clone())
        .map_err(|_| "Quit guard already initialized")?;
    // SAFETY: exact Objective-C NSApplicationDelegate signature; 64-bit macOS
    // NSUInteger return and two implicit (self, _cmd) plus NSApplication argument.
    let added = unsafe {
        objc2::ffi::class_addMethod(
            class as *const _ as *mut _,
            selector,
            std::mem::transmute(
                should_terminate
                    as unsafe extern "C-unwind" fn(&AnyObject, Sel, &AnyObject) -> usize,
            ),
            c"Q@:@".as_ptr(),
        )
    };
    if !added.as_bool() {
        return Err("Could not install the application quit guard".into());
    }
    Ok(())
}
