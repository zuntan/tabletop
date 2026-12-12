#![cfg_attr(all(not(debug_assertions), feature = "desktop", target_os = "windows"), windows_subsystem = "windows")]

#[cfg(feature = "desktop")]
mod shell;

fn main() {
    let arguments: Vec<_> = std::env::args().skip(1).collect();
    if arguments.iter().any(|argument| argument == "--version") {
        println!("Tabletop {}", env!("CARGO_PKG_VERSION"));
        return;
    }
    // Keep the connection-process entry ahead of all GUI initialization.
    // The Rust MCP service is implemented in the next production step.
    if arguments.iter().any(|argument| argument == "--mcp") {
        eprintln!("The application connection service is not available in this development build.");
        std::process::exit(2);
    }
    #[cfg(feature = "desktop")]
    shell::run();
    #[cfg(not(feature = "desktop"))]
    {
        eprintln!("This build has no desktop window support.");
        std::process::exit(2);
    }
}
