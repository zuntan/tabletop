# Tabletop local patch: GTK 3 popup dismissal

Upstream report: [tauri-apps/muda#466](https://github.com/tauri-apps/muda/issues/466).

Base: [muda 0.22.3](https://crates.io/crates/muda/0.22.3)
([upstream commit](https://github.com/tauri-apps/muda/tree/855ec93042987b7c1c55596689bb6b3d8c7ff7e7)).
The crates.io archive has SHA-256
`a5073c48b89ec3e90a41614d8cce4872454709a1247ff1dd7e78796fd7ff6343`.
This directory contains the published sources, normalized manifest, build script,
README and upstream licenses. The only source change is in
`src/platform_impl/gtk/mod.rs`, in `show_context_menu`.

## Reproduction and fix

On GTK 3.24.41 under Wayland, display a menu with
`show_context_menu_for_gtk_window`. From the GTK event loop, call
`deactivate()` or `popdown()` on the mapped `gtk_context_menu()`.
The menu disappears without emitting `cancel` or `selection-done`.
Unpatched 0.22.3 continues iterating after the menu has closed.

Check for a queued result first. If none exists and the popup is no longer
visible, return false and disconnect both handlers. A normal activation hides
the popup before emitting `selection-done`, so handling hide as an immediate
cancel would lose valid selections. No timeout is used in production.

Run from the repository root with a GTK display:

```sh
cargo test --manifest-path src-tauri/Cargo.toml --locked --features gtk-popup-test --test gtk_popup -- --ignored --test-threads=1
```

The regression test uses only GTK and muda. It checks cancellation, selection,
both dismissal paths and selection again on the same menu. A watchdog cancels
a stalled menu and fails the test. For the app, dismiss File, open the main
menu, float Tools, then add a desk tab.

## Removing the override

When upstream ships a fix, remove the muda entry in `[patch.crates-io]` in
`src-tauri/Cargo.toml` and update the lockfile to a compatible registry release.
Keep the test, matching its optional dependency to Tauri's muda version. Check
`cargo tree --manifest-path src-tauri/Cargo.toml -i muda` for a single registry
version. Re-run the above checks before removing this directory.
