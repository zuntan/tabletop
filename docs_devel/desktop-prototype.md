# Desktop Edition prototype

Branch: `feature/tauri-prototype`. This is a development prototype, not a release package.

## Architecture

Tauri 2 hosts the existing TypeScript editor. Rust owns the window, local connection listener and native file I/O. Document encoding, validation, rendering and editing remain shared with Browser Edition. The window can be used without an agent.

The prototype MCP adapter uses Node.js and the existing TypeScript tool implementation. Run `npm run start:desktop-mcp`, or configure the agent to launch `node --import tsx /absolute/path/to/tabletop/src/desktop-server.ts` with the repository as its working directory. `src/server.ts --desktop` is also supported. Start the application first.

The app listens on an ephemeral loopback port; the adapter connects to it. Discovery credentials are stored in a private local file, never passed through conversation. The default is the platform local-data directory under `io.github.zuntan.tabletop.desktop-prototype/connection.json`. `TABLETOP_DESKTOP_CONNECTION` overrides this path in both processes. Stopping the adapter leaves the app running. Requests are not automatically replayed after failure.

## Build and run

After installing the normal Tauri Linux development prerequisites, including WebKitGTK 4.1 development headers:

```sh
npm ci
npm run desktop:build
npm run desktop:start
```

The app icon is derived from the existing `src/assets/desk-link.svg`.

For this Ubuntu trial, missing development headers and WebKitWebDriver were extracted from Ubuntu packages into `/tmp/tabletop-tauri-sysroot`. No system packages or GPU settings were changed. Cargo cache and build output are also isolated under `/tmp`; these directories are temporary and must be recreated if removed.

```sh
CARGO_HOME=/tmp/tabletop-tauri-cargo \
CARGO_TARGET_DIR=/tmp/tabletop-tauri-target \
LIBRARY_PATH=/tmp/tabletop-tauri-sysroot/usr/lib/x86_64-linux-gnu \
PKG_CONFIG_PATH=/tmp/tabletop-tauri-sysroot/usr/lib/x86_64-linux-gnu/pkgconfig \
cargo build --manifest-path src-tauri/Cargo.toml -j 3
```

Build the frontend with `npm run build:desktop` before the Cargo build. The resulting trial executable is `/tmp/tabletop-tauri-target/debug/tabletop-desktop`.

## Verified on Ubuntu / Wayland

Actual Tauri/WebKitGTK automation verified Japanese text display, Markdown and Wireloom rendering, creation and editing, native save, embedded SVG preservation, browser/app document round trips, MCP disconnection with continued human editing, reconnection to the same desk, and cancellation of an unsaved-window close.

`tests/desktop-native.e2e.ts` runs only when `TABLETOP_DESKTOP_WEBDRIVER` is provided. It uses a private discovery path for its test app and closes its own automation window. Set `TABLETOP_DESKTOP_BINARY` to the executable, or `TABLETOP_DESKTOP_SESSION` to an existing automation session.

Normal, Pages and desktop builds passed. Existing unit tests (381), the desktop connection test, two Rust file tests and five targeted browser regression tests passed. TypeScript checking passed. Native screenshots and round-trip files from this run are under `/tmp/tabletop-native-roundtrip-Y9J0G9/`.

## Trial limitations and next decisions

Human trial observations: pan and zoom feel responsive, but the desk sizes differ so this is not a performance comparison. UI font sizing and Markdown checkbox appearance differ from Chrome. The checkbox cause is not established. Image clipboard input and formatted copies across the browser/app boundary need work: current rich copies use a marker plus a lookup through the browser MCP backend. Prefer a shared, self-contained serialized clipboard format for content that can be transferred; unsupported content need not be guaranteed. No clipboard fix has been implemented yet.

External links and separate-image viewing also need explicit desktop handling. Allow choosing between in-app viewing and the external browser; proposed defaults are external browser for links and an in-app zoomable viewer for images. This behavior is not implemented yet.

Before further compatibility work, establish screenshot and WebDriver pointer/keyboard access to the same trial window the human uses. A separate automated window was captured successfully, but mouse/keyboard Actions, real paste and IME behavior are not yet verified. Keep these experiments in separate commits from this baseline.

Adoption criterion from the human trial: avoiding a substantial slowdown in agent development/debugging takes priority over small improvements in interaction feel. Evaluate the capture/inspect/reproduce loop first; reconsider Tauri if maintaining it imposes a persistent development burden.

- One desk/window per application instance. Multiple instances need separate discovery paths; the default file does not provide an instance chooser.
- The intended future model is **multiple desks in one process**, with one app listener routing requests by desk ID. A separate process or port for every desk is not the desired final design. This is a design requirement, not implemented in the trial.
- Node.js is required by the trial MCP adapter. Node-free distribution remains a separate design decision. A Rust adapter could consume tool schemas generated from TypeScript at build time; asset/file handling must also be accounted for.
- Human file dialogs currently request an absolute `.tabletop` path. Native OS file pickers are deferred. Native file size limit is 250 MB; bridge request bodies currently have a 2 MiB limit, restricting large MCP payloads.
- Browser launch, pairing, LAN, bell and sharing tools are not exposed by the desktop adapter. Browser popup-based PNG/PDF actions are hidden pending desktop export UX verification.
- Real Japanese IME composition, OS clipboard behavior, X11, Windows and macOS have not yet been verified. Programmatic Japanese input is not an IME test.
- Discovery files can remain after app exit; the adapter reports the app as unavailable rather than silently connecting elsewhere.
- Installers, release packaging, session restoration and desktop-specific toolbar redesign are outside this trial.
