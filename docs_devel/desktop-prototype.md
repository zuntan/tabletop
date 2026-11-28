# Desktop Edition prototype

Branch: `feature/tauri-prototype`. This is a development prototype, not a release package.

Latest correction (2026-11-29): the Markdown checkbox screen/export defect recorded below is fixed. Earlier observations are retained as investigation history; see the checkbox correction at the end.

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
- The intended future model is **multiple desks in one process**, with one app listener routing requests by desk ID. Tabs switch desk contents; toolbars and status bars are shared across tabs. A separate process or port for every desk is not the desired final design. This is a design requirement, not implemented in the trial.
- Node.js is required by the trial MCP adapter. Node-free distribution remains a separate design decision. A Rust adapter could consume tool schemas generated from TypeScript at build time; asset/file handling must also be accounted for.
- Human file dialogs currently request an absolute `.tabletop` path. Native OS file pickers are deferred. Native file size limit is 250 MB; bridge request bodies currently have a 2 MiB limit, restricting large MCP payloads.
- Browser launch, pairing, LAN, bell and sharing tools are not exposed by the desktop adapter. Browser popup-based PNG/PDF actions are hidden pending desktop export UX verification.
- Real Japanese IME composition, OS clipboard behavior, X11, Windows and macOS have not yet been verified. Programmatic Japanese input is not an IME test.
- Discovery files can remain after app exit; the adapter reports the app as unavailable rather than silently connecting elsewhere.
- Installers, release packaging, session restoration and desktop-specific toolbar redesign are outside this trial.

## Persistent-window debugging experiment

The first manually launched window did not allow automation. Tauri/Wry reads `TAURI_WEBVIEW_AUTOMATION=true` when creating its WebKit context; the current integration cannot attach WebDriver later to that window. Its desk was copied without deleting the original into a driver-launched window, titled `Tabletop — 操作検証（この窓を使用）`. The new window remains open for human use: screenshots, DOM/style inspection and input tests all address that same window.

The following is a Linux development setup. The driver and matching WebKitGTK version must be available. Start the driver with a dedicated discovery path; this environment is inherited by the app it launches:

```sh
TAURI_WEBVIEW_AUTOMATION=true \
TABLETOP_DESKTOP_CONNECTION=/tmp/tabletop-dev-connection.json \
GDK_BACKEND=wayland \
WebKitWebDriver --host=127.0.0.1 --port=18474
```

In another terminal:

```sh
npm run desktop:debug -- start \
  --url http://127.0.0.1:18474 \
  --binary /absolute/path/to/tabletop-desktop \
  --connection /tmp/tabletop-dev-connection.json
npm run desktop:debug -- inspect
npm run desktop:debug -- capture --out /tmp/tabletop-window.png
npm run desktop:debug -- eval --file /absolute/path/to/inspection.js
npm run desktop:debug -- actions --file /absolute/path/to/actions.json
```

The private session file defaults to `/tmp/tabletop-desktop-debug/session.json`; use `--state` to choose another file. `eval` takes a WebDriver script body (use `return` for results); `actions` takes a standard WebDriver Actions JSON body. Reuse this session rather than creating a new window for each check. The helper records recent pointer/key/paste events and uncaught JavaScript errors; `inspect` returns them with viewport, focus and UI state. It does not provide the full Chrome network/profiler/debugger experience.

Automation is opt-in and controls the application with powerful script access. Keep the driver loopback-only, use a development window, and stop the driver when done. The app's ordinary launch remains automation-disabled; this work does not disable its sandbox or expose an unauthenticated debug endpoint in the production app. WebDriver's local port has no app pairing-token protection and should not be treated as equivalent to the authenticated MCP bridge.

### Observed results

- Screenshot and DOM/computed-style inspection: successful in the persistent native window. Missing Markdown checkbox marks can be seen directly; no dependence on the human describing them.
- Trusted click, typing, scroll, shape drag and Ctrl+Z: successful. The test adds/removes its own shape and does not move human objects.
- Coordinate issue: with devicePixelRatio about 1.10, this WebKitGTK/Wry combination delivered raw driver coordinates divided by that scale. Multiplying CSS coordinates by DPR restored correct targeting. `actions --css-coordinates` enables this explicit workaround for absolute viewport coordinates. It is not assumed to be needed on every OS or display configuration.
- Clipboard: trusted copy/paste events arrive, but the temporary input's expected text did not round-trip. The target's Ctrl+A selection was also inconsistent. This remains a failing check, not a successful clipboard test. Event delivery is established; complete shortcut/clipboard semantics are not.
- PNG region and full-desk PDF: existing renderers produced outputs through the native connection without changing the app code. Japanese, PNG/SVG, Mermaid and Wireloom were visible after rendering the PDF back to PNG. Markdown checkbox appearance/state was defective (the screen view was also defective). A Web iframe used the documented placeholder. Native file-menu export UX remains unimplemented.
- Actual Japanese IME and OS dialogs remain untested. The development-only driver approach on other platforms remains unverified; do not infer macOS WebDriver availability from Linux success.

Run the opt-in input diagnostic only while the human is not interacting with the window:

```sh
TABLETOP_DEBUG_STATE=/tmp/tabletop-desktop-debug/session.json \
node --import tsx --test tests/desktop-input.e2e.ts
```

It intentionally reports failure while clipboard round-trip is broken, after recording the other results. It refuses to start if a form/editor has focus. Do not replay failed mutations automatically. The test writes `/tmp/tabletop-desktop-input-report.json` and screenshots. The trial export files are diagnostic artifacts under `/tmp`, not approved release outputs.

Conclusion: native observation and basic input are technically feasible on this Linux setup, but parity with Chrome DevTools and unchanged development speed are not yet established. The reusable helper removes repeated connection setup; coordinate handling and clipboard behavior still need work. Keep the prototype decision open.

## Follow-up: Linux display backends and support scope

The supported development/test targets are Linux and Windows. macOS is best effort: it may work, but no Mac-specific validation or fixes are promised at this stage. Windows has not yet been tested for this prototype. Linux needs checks under both Wayland and X11. Distinguish a native X11 login from an X11 client using XWayland inside a Wayland desktop.

The follow-up used Ubuntu 24.04.5 LTS, GNOME Shell 46.0-0ubuntu6~24.04.17, GTK 3.24.41-4ubuntu1.3, WebKitGTK/JavaScriptCore 2.52.6-0ubuntu0.24.04.2 and Wry 0.57.4. GNOME text scaling was 1.10; observed devicePixelRatio was about 1.10. No system setting, package or driver was changed.

Two disposable native windows were driven with the same script, using `GDK_BACKEND=wayland` and `GDK_BACKEND=x11`. Both ran in the existing Wayland desktop session. A normal X11 login is still untested. The human's existing app window and desk were left unchanged.

| Probe | Wayland backend | X11 backend through XWayland |
| --- | --- | --- |
| Unique text copied with Ctrl+A/C/V | Failed | Passed |
| Same test with Tabletop DOM/listeners removed | Failed | Passed |
| Clipboard API text write followed by keyboard paste | Failed despite resolved write promise | Passed |
| PNG write followed by paste-event files/types | No image exposed | No image exposed |
| Raw pointer coordinates at DPR 1.10 | Offset | Offset |
| Coordinates multiplied by DPR | Within 0.5 CSS px on each axis at measured points | Same |
| WebDriver element-click endpoint | Offset too | Offset too |

Every clipboard attempt used a fresh random test string so a stale clipboard could not produce a false success. Key input was compared with/without WebDriver release-actions and with element send-keys. These checks establish a backend-dependent automation problem, not that human copy/paste necessarily fails. A positive PNG write promise alone does not prove the OS clipboard changed; reading PNG through the asynchronous clipboard API remains to be tested. Do not attribute the entire issue to Wayland, Ubuntu, WebKit or Tabletop without further evidence.

Pointer measurements used 1440x960 and 1100x800 window sizes at three interior positions (20%, 50%, 90% of each viewport dimension). DPR correction was stable there. Other scale factors, monitor changes and mixed-DPI configurations remain untested. Element-click does not avoid this issue on the current stack.

Minimal checkbox controls, including controls inside an SVG foreignObject, can display check marks in an isolated document. The actual Tabletop card/export defect remains unresolved; it is not evidence that WebKit universally cannot render checkbox pseudo-elements. A data-SVG background is also a possible rendering alternative, not an implemented fix.

The reproducible probe is intentionally destructive to its disposable window's DOM and refuses a nonempty desk:

```sh
node scripts/desktop-compat-probe.mjs \
  --state /path/to/disposable-session.json --disposable-window
```

It leaves ordinary working windows alone and produces a private report plus a screenshot under a new `/tmp/tabletop-native-compat-*` directory. Clipboard mismatches are reported as booleans/lengths rather than publishing the clipboard's actual contents. The main results of this run are under `/tmp/tabletop-native-compat-jaL9J7` (Wayland) and `/tmp/tabletop-native-compat-bl0gZI` (X11 backend). No release behavior was changed by these experiments.

Remaining validation priorities: actual IME composition/candidates/commit/cancel and candidate positioning at different desk zoom/scroll positions; a true X11 login; Windows input/capture/export; mixed display scale; image clipboard input and formatted object transfer; full document checkbox rendering and export. The human's report about Wayland candidate windows obscuring input was general desktop experience, not a reproduced Tabletop defect. Do not mark it as a confirmed Tabletop bug.

Engine choices remain open. The current prototype uses Tauri 2. Tauri 3 alpha adds a Chromium CEF runtime, but it is not a Tauri 2 switch and is still prerelease; the official guide recommends production apps remain on 2.x. Electron bundles Chromium and Node.js and is a comparison candidate if developer tooling/maintenance cost is better. No migration or Electron implementation has been authorized by the discussion alone.

References: [Tauri 3 CEF](https://v3.tauri.app/develop/cef/), [Tauri 3 migration status](https://v3.tauri.app/start/migrate/from-tauri-2/), [Electron](https://www.electronjs.org/docs/latest/).

Authorization is also an unresolved production requirement. Loopback plus a user-private connection file does not distinguish an approved agent from another agent running as the same OS user with access to that file. The trial checks the token but has no per-connector approval, connection list or revocation UI. A future design must reject unapproved readers before exposing desk names/content/images and support individual approval/revocation. Per-connector tokens stored as ordinary same-user-readable files alone do not solve isolation from another process of that user. No claim of protection against such an agent is made by this trial.

## Markdown checkbox correction (2026-11-29)

The checkbox state was correct. In the native app, relatively positioned checkbox elements inside transformed SVG foreignObjects were painted incorrectly: boxes could disappear on screen and checks could disappear from export. Setting a regular HTML container to position:relative also visibly displaced its contents in this test, which narrowed the issue to positioned HTML in the SVG view, rather than a missing font glyph.

The fix keeps native checkbox semantics/events but uses static positioning, resets inherited form padding, and paints the tick as a small self-contained SVG background. Its stroke follows the Markdown text color. The preview uses the same decoration. No Markdown syntax, document format, click/Undo behavior or logical text-position/copy representation changes. The obsolete pseudo-element export reconstruction was removed; the existing computed-style capture retains the SVG background.

Validation: Markdown unit tests (7) and Chrome regressions for Markdown, preview, text selection/copy and AI text selection (8) passed. Desktop and browser builds and TypeScript checking passed. A native WebKit regression checked actual screenshot pixels for checked and unchecked boxes at font sizes 18/28 and zooms 40/70/100/140 percent; it also checked PNG pixels, real pointer toggling and Undo. PDF output was rendered back to PNG and visually confirmed. Windows and macOS were not tested.

The native regression requires an empty disposable app window:

```sh
TABLETOP_CHECKBOX_STATE=/path/to/disposable-session.json \
npx tsx --test tests/desktop-markdown-checkbox.e2e.ts
```

It leaves its two sample cards in the test window for inspection and writes diagnostic artifacts under `/tmp/tabletop-checkbox-*`. Samples in this run include `fixed-screen.png`, `fixed-export.png`, `fixed.pdf` and `fixed-pdf.png` with that prefix. It must not be aimed at a nonempty working desk.
# 11/29：机タブの表示試作

`desktop-tabs-prototype.ts` はアプリ版だけに下側の机タブを表示する小さな見本。
実際の机は最初のタブだけで、残りと追加ボタンは無効な表示用。タブ名は現在の机名に追従する。
固定のブランド名・説明は省き、机名と既存の操作を残す。共通のツールバー・プロパティ・ステータスバーはそのまま。
複数机の管理、タブ切替、配置の保存は未実装。ツールのフロート・ドッキングも今後の確認候補で、今回は作り込まない。

