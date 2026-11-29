# Windowsでのアプリ試作確認

対象は `feature/tauri-prototype`。正式リリースやmainへのマージではない。
まずビルド済みのWindows x64用exeを手元のWindowsで動かす。実行するだけならRustやC++コンパイラ、Node.jsは不要。WebView2 Runtimeは必要。
AI接続まで試す場合だけ、現在の試作では別途Node.jsとMCPアダプターが必要になる。

## まず確認すること

1. 起動して下側の机タブが見える（最初のタブだけが実際の机）。
2. カードへ日本語を入力し、変換・確定・Escでの取り消し。候補位置も見る。
3. 数文字入力してCtrl+Z、Ctrl+Shift+Z／Ctrl+Y。コピー直後でも戻せるか。
4. メモ帳等と文字を双方向にコピー・貼り付ける。
5. ペイント等で画像そのものをコピーし、机へCtrl+V／貼り付けボタン。ファイル名だけのコピーとは区別する。
6. カードの移動・リサイズ・拡大縮小。選択位置と操作位置が合うか。
7. `.tabletop`で別名保存し、閉じて再起動・再読込して内容を確認する。Linuxで保存した机も開いてみる。

見た目のわずかな差は許容。文字・チェック欄・図の欠け、入力やUndoの不具合、座標のずれは記録する。最初は普段の大事な机ではなく確認用の机を使う。

確認結果とともにWindowsの版、WebView2の版、画面の拡大率を残す。ここが未実施の間はWindows対応を確認済みとはしない。

## Linuxからexeを用意する場合

Tauri公式は `cargo-xwin` によるLinux→Windows MSVCのクロスビルド手順を公開している。ただしVM／Windows CIより検証が少ない方式である。
今回必要なのはexe単体で、NSIS／MSIインストーラーは作らない。

必要なもの：cargo-xwin、LLVMのclang-cl／lld-link／llvm-rc、現在のRustと同じ版のWindows MSVC標準ライブラリ、Microsoft CRT／Windows SDK。
グローバルなRust既定値やOSパッケージを変える必要はない。環境を用意した後は次のスクリプトを使う。

```sh
bash scripts/build-desktop-windows-cross.sh
```

この試作の準備では `/tmp/tabletop-windows-cross/` にLLVMのUbuntuパッケージを展開し、cargo-xwinをPythonのtargetディレクトリへ導入した。Rust公式マニフェストのSHA-256と一致するWindows標準ライブラリを取得し、元のsysrootは変更せず一時sysrootへ組み合わせた。Windows SDK／CRTと出力も一時領域に分けている。

```sh
export PATH=/tmp/tabletop-windows-cross/tools:/tmp/tabletop-windows-cross/python/bin:$PATH
export PYTHONPATH=/tmp/tabletop-windows-cross/python
export CARGO_HOME=/tmp/tabletop-tauri-cargo
export CARGO_TARGET_DIR=/tmp/tabletop-windows-cross/target
export CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_RUSTFLAGS='--sysroot=/tmp/tabletop-windows-cross/rust-sysroot -C target-feature=+crt-static'
export XWIN_ARCH=x86_64
export XWIN_CACHE_DIR=/tmp/tabletop-windows-cross/xwin
bash scripts/build-desktop-windows-cross.sh
```

これらの一時ディレクトリは消えた場合に再構築が必要。スクリプトはOSへのツール導入やrustup設定の変更を行わない。cargo-xwinはSDK未キャッシュ時に自動取得する。

クロスビルドではcargo-xwinがCRTを設定するため、スクリプト内で `TAURI_CONFIG` の `build.windows.staticVCRuntime=false` を重ねる。今回、両者のUCRT除外指定が競合して基本関数が未解決になったための対応。通常のWindowsビルド用設定は変えず、既存のTAURI_CONFIGの他の項目も保持する。Rust側の `+crt-static` と、Tauri側の補助設定の無効化は別の指定である。

今回の結果：Linuxからrelease用のWindows x64 GUI exeを生成できた。PE形式を確認し、静的なインポート表にはWindows標準DLLだけが現れ、GTK／Visual C++ランタイム／WebView2Loaderの追加DLLは現れなかった。実行時に必要なWebView2 Runtimeとは別の話であり、Windowsでの起動成功はまだ確認していない。

`src-tauri/icons/icon.ico` は既存の256px PNGをそのまま包んだWindowsリソース用アイコン。絵柄やピクセルは変更していない。

## Windowsでソースからビルドする場合

クロスビルドに問題がある場合の代替。Microsoft C++ Build Toolsの「C++によるデスクトップ開発」、MSVC版Rust、WebView2、Node.jsを用意する。既存環境へ追加が必要な場合は、その対象と影響を先に確認する。

PowerShellで、試作ブランチの作業ディレクトリへ移動して実行する。

```powershell
npm.cmd ci
npm.cmd run build:desktop
cargo build --release --locked --manifest-path src-tauri/Cargo.toml
.\src-tauri\target\release\tabletop-desktop.exe
```

`npm.cmd`を明示するので、PowerShellの実行ポリシーを緩める必要はない。Linux用のnode_modules／targetをWindowsへコピーしない。

## 自動操作の確認は次の段階

手操作で基本が動いた後に、WindowsのWebView2を操作・撮影する経路を確認する。現在の `desktop-debug.mjs` はLinuxのWry／WebKitWebDriverのcapabilitiesで開始する実装で、そのままWindowsで使えると扱わない。
またLinuxで観察したDPR倍率の座標補正をWindowsへ無条件で適用しない。Windows側のドライバと同じウィンドウ上で測定して判断する。

公式資料：

- [TauriのWindows必要環境](https://v2.tauri.app/start/prerequisites/#windows)
- [Windowsへのクロスビルド](https://v2.tauri.app/distribute/windows-installer/#build-windows-apps-on-linux-and-macos)
- [cargo-xwin](https://github.com/rust-cross/cargo-xwin)
- [TauriのWebDriver](https://v2.tauri.app/develop/tests/webdriver/)

## 今回の試作成果物

バイナリのソースコミットは `6e37959`。Rust 1.95.0、cargo-xwin 0.24.2、LLVM 18.1.3でクロスビルドした。

- `release-artifacts/tabletop-desktop-windows-x64-prototype-6e37959.zip`
- 同名の `.zip.sha256`

ZIPにはexe（16,160,768バイト）、5オブジェクトの確認用机、Windows向けREADME、ビルド・確認手順、ライセンス資料を同梱。Rustの選択依存276クレートはCargo.lockのSHA-256に一致する原本アーカイブも含めた。個人の机、接続情報、Node.js、Windows SDK自体は含まない。

確認用机は共通の保存・読込処理で往復検証済み。ZIPのCRC、exeの一致、Windowsのファイル名として使えない文字が含まれないことを検査した。ZIPに同梱したLLVM／クロスビルド環境はなく、手元のWindowsでexeを起動するだけならコンパイラは不要。

この成果物はローカルの試作用で、リリース作成・タグ付け・GitHubへの公開は行っていない。Windows側の実機結果を受けてから次の判断をする。
