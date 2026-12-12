# v0.5.0 リリース検証

## 範囲

読書用ホイール移動、Shiftによる小ズーム、全体・選択範囲・横幅の独立フィットボタン、ベル／▲ボタンの非表示。Tauri版の製品化は含まない。

## 公開前の確認（2026-12-12）

- 通常ビルド・Pagesビルド：成功（型検査、日英キー照合、ライセンス生成を含む）。
- 単体テスト：488件成功。
- 関連ブラウザテスト：35件成功。ホイール・フィット・文字選択・AI文字選択・ベル通信・言語切替・複数机を確認。
- Pages初期表示・単体版・SAVE AS：3件成功。
- 本番依存の npm audit：0件。
- git diff --check：成功。

ベルと▲は通常画面で非表示。既存通信・伝言欄の回帰テストでは、非表示を確認した後、テスト内だけ表示を戻して従来機能を検証する。

タグの配布ZIPについて、Gitのない展開先での導入・ビルド・接続・保存・読込を確認してから公開する。公開結果は後続の記録へ追記する。

## タグ・配布候補・公開状況

- 最終タグのソース：`99978830494f13398fe56946997f258ded2825fa`。develop/main/v0.5.0 をpush済み。
- 初回ローカル候補 b70ae84 のZIPをGitのない展開先へ導入し、両ビルド・単体488件・MCP接続・保存読込に成功。生成処理で元ソースが変わらないことを照合。
- 最終タグのZIPとの差分は INSTALL.md、INSTALL_en.md の版表記と release-info.json のコミット情報だけ。最終版はタグから再生成。
- 公開Pages：`Tabletop 0.5.0 (9997883)`、英語ガイド774個、ブラウザエラー0件。WindowsライセンスCIも成功。
- Pages：https://github.com/zuntan/tabletop/actions/runs/48938803186
- Windows：https://github.com/zuntan/tabletop/actions/runs/48938802814

## 公開を保留している理由

リリースCI初回は、Gitのない展開先で両ビルドが成功した後、単体テスト487/488件で失敗。
`startup-port-conflict.test.ts:132` の「offline recovery clears an old handoff ticket after a failed attempt on the same target port」が、待受停止を期待していたところ稼働中だった。

クライアント側close完了はサーバー側の待機接続除去を保証しないため、ポート変更の接続中ガードで拒否され、意図したbind失敗に到達していない可能性がある。単独再実行、および接続復旧テスト8件は成功。製品側の不具合が確定したわけではない。テスト結果を無視して公開しない。

- Release CI：https://github.com/zuntan/tabletop/actions/runs/48938802951
- 現在のGit認証はcontents操作には使えるが、Actions再実行は `Resource not accessible by personal access token` (403)。
- CUAのブラウザアクセスホストも利用できず、マスターへ「Re-run failed jobs」を依頼した。
- GitHub Release草案を作成済み（ID 479206830、tag_name v0.5.0）。**未公開。**
- 再実行成功後、CIの添付ZIPを取得し、SHA-256・全内容・release-infoを照合。実際の添付物から動作確認してから草案を公開する。
- mainと公開タグを動かさず、この進捗記録と机はdevelopへ保存する。
