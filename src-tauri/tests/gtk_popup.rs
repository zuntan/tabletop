#![cfg(all(target_os = "linux", feature = "desktop"))]

use gtk::{glib, prelude::*};
use muda::{ContextMenu, Menu, MenuItem};
use std::{cell::Cell, rc::Rc, time::Duration};

#[test]
#[ignore = "requires a GTK display"]
fn gtk_popup_returns_after_dismissal_and_can_be_reused() {
    gtk::init().unwrap();
    let owner = gtk::Window::new(gtk::WindowType::Toplevel);
    owner.set_default_size(360, 230);
    owner.show_all();
    let menu = Menu::new();
    menu.append(&MenuItem::new("New", true, None)).unwrap();
    let popup = menu.gtk_context_menu();

    for action in ["cancel", "select", "deactivate", "popdown", "select"] {
        let m = popup.clone();
        let mapped = Rc::new(Cell::new(false));
        let observed = mapped.clone();
        glib::timeout_add_local_once(Duration::from_millis(150), move || {
            observed.set(m.is_mapped());
            match action {
                "deactivate" => m.deactivate(),
                "popdown" => m.popdown(),
                "cancel" => m.cancel(),
                _ => {
                    let item = &m.children()[0];
                    m.select_item(item);
                    m.activate_item(item, true);
                }
            }
        });

        // Unpatched muda still pumps GTK while waiting for a missing signal.
        // Release that wait so a regression fails the test instead of hanging it.
        let timed_out = Rc::new(Cell::new(false));
        let flag = timed_out.clone();
        let rescue = popup.clone();
        let timeout = glib::timeout_add_local_once(Duration::from_secs(2), move || {
            flag.set(true);
            rescue.cancel();
        });
        let pos = muda::dpi::LogicalPosition::new(20, 20);
        let selected = menu.show_context_menu_for_gtk_window(&owner, Some(pos.into()));
        assert!(!timed_out.get(), "menu tracking stalled after {action}");
        timeout.remove();
        assert!(mapped.get(), "popup did not map before {action}");
        assert_eq!(selected, action == "select", "{action}");
    }
    owner.close();
}
