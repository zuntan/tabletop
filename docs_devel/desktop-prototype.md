# Desktop Edition prototype

Branch: `feature/tauri-prototype`. This is a development prototype, not a release package.

Latest corrections (2026-11-29): the Markdown checkbox screen/export defect is fixed. Linux native text-field Undo/Redo and external image/text paste are also corrected and verified; see the final correction section. Earlier failures below are investigation history, not the current result. Windows/macOS remain unverified.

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

## 11/29：気になる部分だけの追加確認

比較の基準はピクセル単位の一致ではなく、読める・入力できる・操作位置が合う・内容が欠けないこと。OS／エンジンの差による専用分岐を描画・編集の各所へ散らさず、接続部へまとめられるかも採用条件とする。Tauri採用やリリース版はまだ確定しない。

### 別窓の共通ツール

空の検証アプリだけで、小さな別窓から既存のスナップ・プロパティ表示を操作した。別窓→机、机→別窓の双方向反映と、別窓を閉じて再表示しても状態を維持することを確認した。コピーした状態を別窓で持たず、既存のメイン側の操作を呼んで表示を同期している。WebDriverも同じプロセス内の両窓を切り替えて操作・キャプチャできた。

これはフロートを実現するための最小検証であり、実ツールバーの移設、ドラッグによるドッキング、位置保存、複数机への切替を実装したものではない。Windows・通常のX11ログインは未確認。Waylandでの窓の配置制御も今回の合格条件に含めていない。

検証用コマンド `desktop_probe_window` は debug ビルドかつ `TABLETOP_DESKTOP_TOOL_PROBE=true` のときだけ有効。別窓はイベントと自身の閉じる操作だけを許可し、ファイル操作や机へのMCP要求は既存のmain窓の制限を維持する。通常起動では別窓は出ない。

```sh
# 上記環境変数で起動した、空の検証アプリのWebDriverセッションに対して実行
node scripts/desktop-window-probe.mjs --state /path/to/private-session.json --disposable-window
```

実行結果：`/tmp/tabletop-window-probe-X5s2wJ/`。初回は別窓を正常に閉じた後に、閉じた対象へWebDriverのrelease-actionsを送って検証が停止した。残った窓を確認してから検証側の後処理を修正し、再実行で通過した。アプリの閉じる処理の失敗ではない。

### 実カードの入力・クリップボード

ユーザーが既存のWayland検証アプリのカード編集欄で日本語を入力した。trustedなcomposition／inputイベントが届くことを観察した。候補位置に違和感があったが、この端末の別の入力欄でも同様の一時的な症状があり、現在は解消したとの報告。Tabletop／Tauri固有の問題とは確定しない。今回の検証でIME設定やOS環境は変更していない。

ユーザーの追加確認で、コピーをしなくても数文字入力した直後のCtrl+Zが効かないことが再現した。カード編集中の文字UndoはWebViewの入力履歴、確定後の机のUndoはTabletopの履歴。コピーそのものはUndoの対象ではないが、コピー前の入力履歴は戻せるべき。

追加の自動検証は仮設inputではなく実カードの編集欄で行った。ただし期待した入力文字列が成立せず、コピー→Undo／Redo／文字往復は前提不成立で未判定。Undoが壊れているとは結論しない。

そこで同じ実カードのtextareaへ `execCommand('insertText')` で一時的な文字を追加し、入力履歴とキー操作を分けて追試した。queryCommandEnabled('undo') はtrue、Ctrl+Zでは変化なし、`execCommand('undo')` では追加前に戻り、`redo` では追加後へ復元した。最後に下書きをキャンセルし、元のカード本文を維持した。結果：`/tmp/tabletop-undo-command-probe.json`。この追試の文字挿入自体は物理キー入力ではないが、ユーザーの物理Ctrl+Zの失敗と合わせて、入力履歴自体ではなくショートカット経路の不具合とみる根拠になる。

Tauri本家にもLinuxの素の入力欄で同じ症状の[Issue #16299](https://github.com/tauri-apps/tauri/issues/16299)がある。報告環境のWebKitGTK／Wryは今回と異なるため、全原因が同一とは断定しない。入力欄に限ってUndo／Redo命令へ接続する小さな回避策が候補。今回その恒久パッチは実装せず、ブラウザ版・机全体のUndo・IME変換中の操作を壊さない範囲で別途検討する。

PNGは固有色の画像を使用し、writeのPromiseは成功したが、別のtrustedクリックからのClipboard API readはNotAllowedError。Ctrl+Vには画像ファイルが届かず、ツールバーの貼り付けでも画像カードは作成できなかった。これは今回の自動操作条件下の結果であり、writeの成功通知だけでOSへ画像が入ったと判断しない。外部画像アプリから人が実画像をコピーした経路は未確認。

```sh
npx tsx scripts/desktop-card-input-probe.mts --state /path/to/private-session.json --disposable-window
```

空の検証アプリ専用。実行すると検証用文字列・画像でOSクリップボードを上書きする。結果は文字列や画像の実内容を公開せず、成功・不一致・型・長さ等で記録する。実行結果：`/tmp/tabletop-card-input-probe-uXhX87/`。同ファイルのtyped:falseに続くUndo／コピー結果は未判定として読む。読み取り拒否のデータをWebDriverプロトコルエラーと混同した記録処理を修正して完走した。入力・貼付処理自体を変更するパッチは行っていない。

今回はここまで。入力欄Undoショートカットの回避、候補位置の原因追究、画像クリップボードのネイティブ実装、ドッキングUIの完成は別の作業として扱う。

採用評価：Undoは日本語・IMEに限定されない基本入力機能として扱う。軽微な見た目の差は許容する一方、既知の基本操作の問題をアプリで補う必要があることは減点材料。小さな回避が可能でも、回避策が積み重なる保守負担とOS別分岐の散らばりを重視する。別窓・入力の検証コードは `fbf5e60`、先行するタブ表示試作は `56d6fe5`。

## 11/29：入力Undoと外部画像・文字コピペの修正

ユーザーから継続・修正の指示を受けて実施。Linuxの接続部分へまとめ、文書モデル・描画・書式・ファイル形式を変更していない。追加のRust／JSライブラリやOSパッケージ、GPU／IME設定の変更はない。

### 修正範囲

- `desktop-text-input.ts`：Linuxアプリの標準テキスト入力欄だけでCtrl+Z／Ctrl+Shift+Z／Ctrl+YをWebViewのUndo／Redoへ接続。IME変換中、読み取り専用・無効な欄、独自エディタには介入しない。机全体のUndoは既存処理のまま。
- Tauriのmainウィンドウだけを既存設定から作成し、公式の `enable_clipboard_access()` を有効にする。別窓に一律付与する設定ではない。以前のClipboard API read拒否はこの許可なしの条件で観察したもの。
- キャンバスへの明示的な貼り付けでWebKitが画像ファイルを省略する場合、`desktop-host.ts` から既存のClipboard API読取を利用する。構造化された机内コピーのマーカーや既に届いているファイルを保持。待機中に文書が入れ替わった場合は貼り付けを中止する。
- Linuxの標準入力欄でも明示的なpasteイベントが空の場合だけreadTextで補い、`execCommand('insertText')` で入力履歴を保持する。待機中に値・選択範囲・フォーカス・変換状態が変わった場合は挿入しない。OSクリップボードを監視・定期取得する処理ではない。

### 確認した結果

UbuntuのWayland／WebKitGTK上で、外部プロセスwl-copyが所有する48×32 PNGを実際のOSクリップボードから読み戻し、バイト一致を確認してからテストした。Ctrl+Vと既存の貼り付けボタンの両方で画像カードができ、左右の色・サイズが元と一致し、貼り付けUndoも成功。Chromeでコピーした同じ画像もCtrl+Vで入り、画素一致を確認した。画像のwrite Promiseの成功だけでは合格にしていない。

日本語入りの固有テキストを外部から実カード編集欄へCtrl+Vし、入力Undo／Redoとコピー後Undoを確認。OSクリップボードを別の文字列に置き換えてからカードの選択文字をCtrl+Cし、OS側が正しい文字列へ変わることも確認した。貼付読取の待機中に追加入力した下書きは保持される。

外部Webカードと同じ `sandbox="allow-scripts"` 条件の検証ページからはClipboard API readがNotAllowedErrorとなることも確認した。今回のmain編集画面への許可が、埋込みページでの読み取り成功を意味するものではない。

実行したチェック：

- デスクトップ・ブラウザ両ビルドとTypeScript検査：成功。
- ブラウザ版の関連テスト17件：成功（机内・机間コピー、書式、カード編集・プレビュー、文字選択、desktop読取補完のデータ優先順位）。
- ネイティブUndo回帰：成功（Undo／Redo、コピー後、IME変換中の非介入、机履歴との分離）。
- ネイティブ画像・文字クリップボード回帰：成功（外部OSデータ、画素、入力履歴、OSへのコピー、新しい下書きの保護）。

```sh
# それぞれ空の使い捨てアプリで実行。通常の作業机は使わない。
TABLETOP_INPUT_UNDO_STATE=/path/to/private-session.json npx tsx --test tests/desktop-input-undo.e2e.ts
TABLETOP_CLIPBOARD_STATE=/path/to/private-session.json npx tsx --test tests/desktop-clipboard.e2e.ts
```

画像fixtureは `tests/fixtures/clipboard-two-colors.png`。画像／文字テストは既存のwl-copy／wl-pasteを利用し、OSクリップボードを検証データへ置き換える。画像テストの出力例：`/tmp/tabletop-external-clipboard-m5EYf6/`。テスト側ではwl-copyの常駐子プロセスが持つパイプを待ち続けないようにしている。

ユーザーの入力済み旧検証机は、内容と保存リビジョンを確認してから別名保存して閉じた：

- `docs_devel/desktop-prototype-input-check.tabletop`（3オブジェクト）
- `docs_devel/desktop-prototype-window-check.tabletop`（3オブジェクト）

これらはローカルの入力記録として保管し、コードのコミットには含めない。元からあったtrial／before-debug机も残す。

### 残る範囲

IME候補位置の一時的な違和感は他の入力欄でも発生しており、原因未確定のまま。今回の貼り付け検証は実IMEの全動作や候補位置を保証しない。Linuxの通常X11ログイン、Windows／macOS、他の表示倍率・モニター、画像のアプリ外へのコピー、ブラウザ／アプリ間の書式付きオブジェクト転送は別途確認する。

今回の2点は小さな接続部の補完で収まったので、Tauriの試作を続ける根拠は増えた。ただし専用アプリ化・Tauri採用・リリース番号はまだ確定していない。

修正コミット：`e29d40a`。保存したinput-check机は修正版アプリに復元し、画面上でも3カードと入力本文が保持されることを確認して開いたままにした。旧版用の検証ドライバと一時HTTPサーバー・Chromeの検証専用タブは終了。開発机には15の結果カードを追加した。

## Windowsへの持ち出し準備

Windows x64用exeのクロスビルドに成功し、試作ZIPを用意した。ソースは `6e37959`。Windows実機での起動・入力・表示・保存はまだ未確認。具体的な方法・一時環境・Windowsでの代替ビルド・成果物は [desktop-windows-check.md](desktop-windows-check.md) に分離し、机の16・17へ記録する。現在のLinux用の検証窓と入力机はそのまま残す。

