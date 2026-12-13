# v0.6.0 アプリ版の制作

## 作業範囲・進め方

最新develop（f1c1d25）からfeature/v0.6.0を作成。旧feature/tauri-prototype（b8c1389）は保存し、現行のブラウザ版を基準に必要な機能を移す。初回評価範囲は、Tauri起動基盤、Rust製MCP接続部、複数机タブ、接続承認と机割当、保存・読込。

作業ブランチ内のコミット・push、師匠Astra 6.3による節目のレビュー・修正はセンパイが進める。大きな仕様変更、環境追加、develop/mainへのマージ・公開はマスターへ確認する。

## 合意した境界

- 文書・編集・描画・履歴・保存形式・UIをできるだけブラウザ版と共用。必要なブラウザリファクタも制作範囲に含む。
- 上部ボタン、右部タブ、右下ミニツールバー、机マップは共用UI。内容や対象は各机セッションに結び付ける。
- 机ごとに文書、履歴、保存先、未保存状態、カメラ、選択、検索を保持する。replaceDocumentでのタブ切替はしない。
- 机設定・アプリ設定・Aboutは別ウィンドウのモーダル。メイン窓の机タブの別窓化とは区別する。
- AI受付はGUIと独立。競合する要求は即時エラーとし、モーダル終了待ちや自動再実行をしない。競合しない確定状態の読取は通す。適用直前にも対象・権限・接続世代・要求の有効性を確認する。
- Rust製tabletop --mcpはGUI初期化前に分岐。stdoutはMCP専用。接続情報のファイル保存やアプリ自動起動はしない。
- ループバックTCPのみ。4文字コードはアプリが発行し起動中に別接続へ再利用しない。人の承認後は別の長い秘密鍵を利用する。接続・許可・鍵はメモリのみ。
- AIごとに許可机を分離し、1机1AI。全要求と机一覧で割当を検査する。
- 通常の保存を基本とし、外部更新時は上書き・別名保存・中止を選ぶ。自動同期・統合はしない。

## 師匠の初期設計レビュー（2026-12-12）

現行main.tsの要求処理を接続方式から分離し、保存・貼り付け・接続・終了を順にホスト境界へ分ける方針。旧試作の要求処理には現行の検索リストやトリムがないためコピーしない。旧Nodeアダプター、接続ファイル、仮タブ、検証専用窓は製品版へ持ち込まない。

共有UIを生成し直すのではなく、対象セッションを切り替える。検索パネルの状態とDOM、プロパティの編集中の下書き等の境界に注意する。別の机で同じオブジェクトIDを使う回帰を含める。非表示机の描画依存操作に別の机のDOMを使わない。

旧bridgeはタイムアウト後も配送済み要求が実行され得るため置換が必要。受付時と実行時の両方で要求・対象・割当を検査する。

## A1：要求処理の接続方式からの抽出

現行main.tsの要求処理をhandleDeskRequestへ抽出。まだ1つのeditor sessionに束縛された関数で、複数机の実装完了ではない。WebSocketのイベント・ID・返信は外側へ残し、別のホストも同じ実行入口を使えるようにする。

抽出レビューで、編集確定後の描画例外が失敗応答となり再実行を誘発する恐れを指摘された。表示更新の例外はUI通知に分け、確定済みの結果を返すよう修正。描画を故障させても編集成功とrevisionが保持され、1回のUndoで戻るブラウザ回帰を追加した。

通常/Pagesビルド、全単体490件、保存・検索・カメラ・トリム・描画故障を含むブラウザ回帰23件が成功。師匠Astra 6.3の再レビューは今回の抽出に起因する追加指摘0件。まだ1机に束縛された足場であり、複数机やTauri起動は次の作業。

## 開発環境

Ubuntu 24.04。GTK3・WebKitGTK実行ライブラリは既存。ビルド用のlibwebkit2gtk-4.1-dev（依存libjavascriptcoregtk-4.1-dev）、librsvg2-dev、WebKitWebDriver用webkit2gtk-driverが不足。

追加の理由・影響を事前報告し、ユーザーのOKを受けた。aptシミュレーションは4追加、既存パッケージの更新・削除なし。sudoパスワードが必要なためユーザーへコマンド実行を依頼。ユーザーの追加完了後、WebKitGTK 2.52.6、librsvg 2.58.0、/usr/bin/WebKitWebDriverを確認。GPU・IME・OS設定の変更は行っていない。

## A2：Tauri起動基盤と実画面検証

Tauri 2.13.0 / tauri-build 2.8.0を公式API資料で確認し固定。src-tauriに任意のdesktop機能を設け、GUIなし構成をビルドできるようにした。Rust --mcpはGUI初期化前に分岐する仮入口であり、この段階のMCPサービスは未実装。版は作業ブランチ内で0.6.0へ更新。通常版・Pages版とは別のdist-desktopを、同じmain.tsと描画コードから生成する。

旧試作からLinux標準入力のUndo補完と画像貼付補完だけを移植。接続ファイル・Nodeアダプター・仮タブ・古いbridgeは移植しない。ネイティブファイル処理はEで実装するため、現在は通常保存を拒否し、ブラウザ用ダウンロードも画面・処理の両方で無効化する。未保存状態を誤って消さない。

実WebViewのスクリーンショットでチェックボックスがカード外へ描画されることを確認。画素検査でchecked ink=0を再現した後、旧試作のstatic配置＋SVG背景方式を選択移植。カード・プレビュー・画像書出しを共通の描画方式へ揃えた。

検証結果：
- GUIなしcargo checkとGUIのcargo build：成功。Cargo.lockで依存を固定。
- デスクトップ画面と通常ブラウザ画面のビルド：成功。
- 単体491件、ブラウザMarkdown/保存/要求処理4件：成功。
- 実WebKitGTK 2.52.6 / wry 0.58.2、Waylandで起動・撮影。ネイティブテスト自身が空の窓とループバックWebDriverを作成し、終了処理まで管理する。
- 日本語/英語描画、標準入力Undo/Redo、文書Undo/Redo：成功。実IME変換の全動作を保証する結果ではない。
- チェックボックスの実画素検査：修正前失敗、修正後成功。スクリーンショット目視でも位置正常。
- ブラウザダウンロードの拒否後にも未保存の終了モーダルが出ることとキャンセルを確認。
- 開発用4パッケージはユーザーが導入し、存在・版を確認済み。
- 師匠Astra 6.3の再レビュー：前回指摘解消、追加指摘0件。

ログ：/tmp/v060-a2-{rust-build,rust-rebuild,frontend-build,browser-build,browser-e2e,final-unit}.log、/tmp/v060-native-checkbox-{before,after}.log。画像：/tmp/v060-native-lifecycle.png。

現在は1机の起動基盤。複数机、Rust MCPサービス、接続承認・机割当、ネイティブ保存、設定のOSモーダル窓は次の制作段階。Windowsの実行・GUIなしビルドの共有ライブラリ依存・外部クリップボードのネイティブ経路はこの段階では未確認。

参考資料：
- https://docs.rs/tauri/2.13.0/tauri/
- https://docs.rs/tauri-build/2.8.0/tauri_build/
- https://v2.tauri.app/develop/tests/webdriver/

## B1：Rust stdio MCPの独立した起動

rmcp 3.13.0を固定し、`tabletop --mcp [--connect tcp://127.0.0.1:4318]` をGUI初期化前に処理する。`--no-default-features`でビルドするとGTK/WebKitの動的依存も外れる。GUI同梱版でも表示サーバーなしでMCPを利用可能。

現在の入口は接続先確認・変更と空の机一覧の3ツールのみ。TCP接続、承認、机操作はDで追加する未実装機能であり、応答のconnectionSupported:falseと説明でも明示する。既定4318はブラウザ4317と分離し、app_connection_setはMCP自身の接続先だけを変更する。loopbackの数値IP・非ゼロポートのみ受理し、設定はメモリから永続化しない。

SDKクライアントからGUIなし/GUI同梱の2ビルドで初期化・ツール一覧・接続先変更後の再取得・非loopback拒否・終了を実施。DISPLAYとWAYLAND_DISPLAYを空にして成功。一時HOMEは実行中・終了後とも空。待機VmRSSは約7MB/44MB（Linuxデバッグビルド、製品メモリの保証値ではない）。GUIなしlddはlibc/libgcc_s/ldのみ。

師匠レビューで未実装なのに起動を促す案内を修正。設定後再取得と終了後の非永続化も検証に追加。ログ：/tmp/v060-b1-final-smoke.log。ソースと試験はtests/desktop-mcp.e2e.ts、Rustの接続先構文検証。

## C1：本物の机セッションと共有UI

DeskSession/DeskSessionsは机ごとのDesk、Camera、PartClipboard、ピン表示、文字選択を保持する。切替に文書の保存・再読込は使わず、Undo/Redo、保存先・dirty状態を維持する。検索リストと文字選択用tokenは各factoryのWeakMapで机ごとに保持。共通UIを再生成せずbindSession→各bindDesk→renderを同期的に実行する。ブラウザ/Pagesも同じ1セッションを使い、机タブのUIだけdesktop限定。

新規/切替/閉じるに対応。編集、ファイル処理、画像・貼付、文具取得、検索、色パレット、モーダル中は切替を拒否する。画像/貼付の保留はbusyとは独立したカウンタでも保持し、反映前のセッション・切替世代・文書世代・revisionを検査。rAFや旅行の世代も切替で無効化する。Cの「開く」と保存付き終了はEのネイティブファイル処理へ接続するため、この段階では明示の破棄/取消のみ。

師匠レビューで画像読込中にcanvas操作がbusyを解除し別机へ反映し得る点を修正。画像入りMarkdownのinnerHTMLで範囲復元を判定する案もやめ、画像/チェックを原子的に扱う論理文字位置で保存。タブfocusでUndoが止まる点、部分更新でdirty印が更新されない点も修正。再レビューで追加指摘0件。

検証：単体492件（同一オブジェクトIDを持つ別机の履歴・選択・保存先隔離を含む）、既存ブラウザ回帰11件成功。実WebViewで検索3リスト、画像を含む本文の文字選択、Undo、異なるカメラの復元、タブfocusからのCtrl+Z、遅延画像decode中のcanvas操作と切替拒否、背景机を閉じる取消/破棄、未保存のアプリ終了確認を実施。

標準WebDriver element.clickはこの環境のfractional scaleで座標をさらにDPR(約1.1)で割り、ボタンの代わりにcanvasへ届いた。テストでpointerMoveを2点実測し、sx=sy=0.909094、offset=0を確認。逆変換し、elementFromPointが目的ボタン内であることを確認してtrusted pointerDown/Upを実行。実クリックでもタブ往復と範囲復元が成功。既存scripts/desktop-debug.mjsの明示的--css-coordinatesとも整合する。OSやアプリの描画倍率は変更していない。

ログ：/tmp/v060-c-{unit,browser-e2e,fixed-native,calibrated-native}.log。画像：/tmp/v060-native-tabs.png。下部ステータスも切替先のrevision/countに更新する。

## 共用UI：ネイティブの別窓フロート

ツール・インスペクター・整列・検索の4窓を実装。`panel.html`は専用の薄い表示エントリーで、`main.ts`やDeskを二重起動しない。共有markup・ControlDesk・property decorationsを抽出し、既存のfactoryで表示する。メインのdesktop-floating brokerとRust panels registryがinstance付き要求を仲介する。Nativeラベルもinstanceごとに分け、旧窓の終了が新窓を消さないようにする。

メインに文書・Undo・検索結果・書式/スタンプ/シール記憶を集約。別窓へは編集用メタデータを送り、画像本体・落書きデータ等を除外する。UI専用操作と文書操作の世代検査を区別し、検索はlistIdも検証。準備完了handshake後に初期状態を強制送信する。更新応答の表示失敗は確定済み操作の失敗へ変換しない。

窓の×は入力確定後に元のドックへ戻る。変換中は閉じず、検証失敗でも入力を保持し、明示的な破棄には確認を出す。メインの配置メニューからも回収できる。窓をまたぐ競合編集・机切替・旧選択への編集を拒否する。

検証：単体493件、既存ブラウザ回帰33件、Linux/Waylandの実WebView統合2件が成功。4フロート同時利用、追加/編集/整列/検索、書式保持、IME・不正入力と個別窓終了を確認。`tests/desktop-floating.test.ts`は準備完了前送信・古い選択・終了通知順の回帰、`tests/desktop-floating.e2e.ts`はNative Window.close()経路を含む。テストで変更する書式スロットは試験前のlocalStorageへ復元する。ログは`/tmp/v060-float-{all-unit,browser,native}.log`。Windowsの実窓テストは未実施。
