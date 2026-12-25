#![cfg_attr(
    all(not(debug_assertions), feature = "desktop", target_os = "windows"),
    windows_subsystem = "windows"
)]

#[cfg(feature = "desktop")]
mod agents;
#[cfg(feature = "desktop")]
mod config;
mod connection_target;
#[cfg(feature = "desktop")]
mod desktop_files;
#[cfg(feature = "desktop")]
mod external;
mod file_common;
#[cfg(feature = "desktop")]
mod file_dialog;
#[cfg(feature = "desktop")]
mod identity;
#[cfg(all(feature = "desktop", target_os = "macos"))]
mod mac_quit;
mod mcp;
mod mcp_transfer;
#[cfg(feature = "desktop")]
mod message_box;
#[cfg(feature = "desktop")]
mod network;
#[cfg(feature = "desktop")]
mod panel_frame;
#[cfg(feature = "desktop")]
mod panels;
#[cfg(feature = "desktop")]
mod popup;
#[cfg(feature = "desktop")]
mod preview;
#[cfg(feature = "desktop")]
mod shell;
#[cfg(feature = "desktop")]
mod window_layout;

fn main() {
    if let Err(error) = run() {
        eprintln!("{error}");
        std::process::exit(2);
    }
}

fn run() -> Result<(), Box<dyn std::error::Error>> {
    let arguments: Vec<_> = std::env::args().skip(1).collect();
    if arguments.as_slice() == ["--version"] {
        println!("Tabletop {}", env!("CARGO_PKG_VERSION"));
        return Ok(());
    }
    // This branch runs before Tauri initializes any window or display connection.
    if arguments.first().map(String::as_str) == Some("--mcp") {
        let target = match arguments.as_slice() {
            [_] => connection_target::parse(connection_target::DEFAULT_TARGET)?,
            [_, flag, value] if flag == "--connect" => connection_target::parse(value)?,
            _ => return Err("Use tabletop --mcp [--connect URI]".into()),
        };
        return tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()?
            .block_on(mcp::run(target));
    }
    if !arguments.is_empty() {
        return Err(
            "Unknown arguments. Use tabletop, tabletop --mcp, or tabletop --version".into(),
        );
    }
    #[cfg(feature = "desktop")]
    shell::run();
    #[cfg(not(feature = "desktop"))]
    return Err("This build has no desktop window support. Use --mcp".into());
    #[allow(unreachable_code)]
    Ok(())
}
