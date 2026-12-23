# v0.6.0 アプリ版の仕上げと確認記録

2026-12-23、`feature/v0.6.0` の `fab418e` までを確認した。対象はアプリ版の日常操作とAI連携。ブラウザ版への機能反映、配布、署名、公開は別工程とする。

## 起動と接続

1. 人が `tabletop` を起動する。ポートの既定値は `127.0.0.1:4318`。競合した場合はその起動だけ別ポートを使うか、待受を開始せずに机を使える。停止中は「アプリの設定 → AI接続」から開始できる。
2. AI側のMCPサーバーには `tabletop --mcp` を指定する。既定以外の接続先には `--connect` に続けて、アプリのステータスバーのポートからコピーした接続文字列を1引数として渡す。未接続なら `app_connection_set` でも変更できる。
3. AIが `app_connect` を呼び、人が照合する4文字コードを伝える。申請を並べて待たせる機能は設けていない。別の申請や編集中のダイアログと競合する場合は、操作を終えてから改めて申請する。
4. 人が承認して担当机を割り当てる。`desk_connections` で見えるのは当該AIの担当机だけ。複数AIを同時に接続できる。1つの机に同時に割り当てるAIは1つ。

無通信での失効はない。通信が途切れた場合、AIは依頼を受けてから `app_connect` の `previousCode` に旧コードを指定する。新旧コードと復元候補を人が照合して再承認すると、担当解除・別AIへの移管・閉じる操作を行っていない机が戻る。明示切断とアプリ終了時には復元情報を破棄する。接続許可の自動継承と編集要求の自動再送は行わない。

## 保存先と反映のタイミング

Tauri の `app_config_dir` を使う。Linux では通常 `~/.config/io.github.zuntan.tabletop/`。既存のWebViewの設定は初期移行時だけ参照する。

| 保存先 | 内容と反映 |
| --- | --- |
| `settings.toml` | 外観・UIフォントはそのアプリ内ですぐに反映。机の基本設定は新しい机、接続設定は次回起動で反映する。 |
| `layout.toml` | 正常終了時に窓、ドック、フロート、パネル群、簡易マップの配置を保存する。 |
| `recent.toml` | 最近使った机の追加、削除、クリアをファイルの最新状態に適用する。 |
| `tls/identity.pem` | TLSを有効にすると、アプリ共用の証明書と秘密鍵を生成する。再生成は確認後に一括置換し、稼働中の待受には従来の証明書を使う。 |
| `.tabletop` | 各机の内容と机固有の設定を保存する。 |

起動ごとに設定を保持し、他の起動中のアプリへ設定変更を配信しない。書込み時はロックを取り、最新のTOMLに変更項目を反映してから同じディレクトリで置換する。接続許可・4文字コード・担当情報・今回だけのポートは設定ファイルに含めない。

## 机データを扱う境界

ループバックの待受は平文TCPまたはTLSを選べる。その他のアドレスでの待受はTLS 1.3を必須にし、同じPCから接続してもLAN用の制限を適用する。接続文字列は `tls://IP:port#指紋`。指紋は証明書のSHA-256をパディングなしのbase64urlで表した43文字。IPv6は角括弧で囲む。接続先の指紋・有効期間が合わない場合は停止し、平文では再試行しない。

| 操作 | ループバック待受 | LAN待受 |
| --- | --- | --- |
| 空机の作成、担当机の操作、画像データの入出力 | 可 | 可 |
| アプリ側のパスを使う読込・上書き・画像取込・出力 | 可 | 拒否 |
| `desk_import` | MCP側の机ファイルを新しい未保存タブに取り込む | 同左 |
| `desk_export` | 表示中の担当机をMCP側にコピーし、元の保存状態とパスは維持する | 同左 |
| `desk_pdf` と `desk_raster` | PDFはパス省略でデータ、PNGは画像と一時ファイル | PDFもPNGもデータだけ |

机の送受信にはMCP側の絶対パスを指定する。アプリに送るのは机のデータで、MCP側の保存先パスは送らない。机の上限は250 MB。1回1 MBまでの分割転送を使う。既存の通常のJSON要求・応答は16 MiBを目安にし、大きな机の参照には `desk_context` を使う。

アプリ版44件、ブラウザ版50件、同名39件。アプリ専用は `app_connect`、`app_connection_set`、`desk_open`、`desk_import`、`desk_export`。同名ツールの最上位の引数名と必須区分を照合し、アプリ版の `desk_pdf.path` だけが任意になった。各ツールの返却内容や操作対象は [接続手順](../src-tauri/help/desk-connections.md) と [ファイル操作](../src-tauri/help/desk-files.md) を参照。メッセージとベル待機は保留。

## 仕上げ時の修正

- `32e9f52`　別の机タブへ貼ると図形や書式を失う現象を再現。人が貼り付けたときだけ、同じ窓で開いている机からコピー識別子が一致するデータを取得する。WebKitGTKのツールバー操作でも貼り付けイベントからデータを読み取る。
- `1d635a4`　終了直前の設定書込み中に編集が入るのを防止。終了失敗時は操作を再開できる。保存する待受設定はRust側でも検査する。
- `fab418e`　接続を外した画面の窓を戻す際、窓の左上が画面中央に来る現象を再現。画面の作業領域、復元するサイズ、倍率を使って配置を計算する。

## 検証

Linux、WebKitGTK 2.52.6、Node.js 24.22.3、Rust 1.100.1 で確認した。

| 対象 | 確認結果 |
| --- | --- |
| 単体テスト | TypeScript 500件、Rustアプリ構成23件。RustのMCP単体構成でも共通3件を再確認。両構成のClippyは警告なし。 |
| アプリの結合テスト | 重複を除く19件。Waylandセッションでの操作と、専用Xサーバーでのコピー・画像・プレビュー・窓位置を含む。200%表示で復元・入力・タブを再確認。 |
| ブラウザ版 | 関連する回帰テスト38件。机ファイル、コピー、書式、フォント、簡易マップ、言語、配色など。ブラウザ版とアプリ版のビルドが成功。 |
| 接続、転送 | 複数起動、競合と再開、再承認、担当分離、証明書再生成、旧指紋の拒否を確認。ループバックにLAN制限を強制したTLS接続で約17 MBの机を往復し、画像2枚の内容を照合。 |
| Windows x64 | `x86_64-pc-windows-gnu` でGUI同梱版とMCP単体版のデバッグビルドが成功。GUI同梱版は生成先にある `WebView2Loader.dll` を参照する。 |

### 再現手順

リポジトリ直下でブラウザ版を先にビルドする。MCP単体版は別の出力先を使うとGUI版の実行ファイルを置き換えずに済む。

```sh
npm run build
npm run build:desktop
npm test
cargo test --locked --manifest-path src-tauri/Cargo.toml
cargo test --locked --manifest-path src-tauri/Cargo.toml --no-default-features
cargo build --locked --manifest-path src-tauri/Cargo.toml
cargo build --locked --manifest-path src-tauri/Cargo.toml --no-default-features --target-dir src-tauri/target/bridge
export TABLETOP_DESKTOP_BINARY="$PWD/src-tauri/target/debug/tabletop"
export TABLETOP_MCP_BINARY="$PWD/src-tauri/target/bridge/debug/tabletop"
npx tsx --test --test-concurrency=1 tests/desktop-{files,floating,layout,lifecycle,mcp,message-box,network,overview,panel-groups,settings,transfer}.e2e.ts
```

GUI検証はWebKitWebDriverとChromeを使用する。テストは一時プロファイルを使う。クリップボードと窓位置の試験は、別のクリップボードを持つ専用のXサーバーで行った。次のフラグ自体には画面を分離する機能がない。画面を分離してから以下を実行する。

```sh
TABLETOP_TEST_WINDOW_PLACEMENT=1 TABLETOP_ISOLATED_CLIPBOARD=1 \
  npx tsx --test --test-concurrency=1 tests/desktop-{clipboard,layout}.e2e.ts
# それぞれの前に専用画面のクリップボードにテスト用の文字列を入れる
npx tsx --test tests/desktop-export.e2e.ts
npx tsx --test tests/desktop-media.e2e.ts
```

### 実機などで残る確認

- Linuxでの日本語・英語混在テキスト挿入、描画、Undoは自動確認済み。実際のIMEの変換・候補窓は未確認。
- 2画面構成の仮想XサーバーをGTKは横長の1画面と認識した。画面外からの復元は実アプリで、異なる倍率や負座標は計算テストで確認した。別々の実モニター、ネイティブXorg、Waylandでの厳密な位置指定は未確認。
- 別の端末を使う実LAN通信、Windowsでの起動・操作、macOSでのビルド・動作は未確認。配布前にWindowsのDLL同梱とWebView2環境も確認する。
