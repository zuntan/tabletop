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

## 初回CI失敗と再実行（履歴）

リリースCI初回は、Gitのない展開先で両ビルドが成功した後、単体テスト487/488件で失敗。
`startup-port-conflict.test.ts:132` の「offline recovery clears an old handoff ticket after a failed attempt on the same target port」が、待受停止を期待していたところ稼働中だった。

クライアント側close完了はサーバー側の待機接続除去を保証しないため、ポート変更の接続中ガードで拒否され、意図したbind失敗に到達していない可能性がある。単独再実行、および接続復旧テスト8件は成功。製品側の不具合が確定したわけではない。テスト結果を無視して公開しない。

- Release CI：https://github.com/zuntan/tabletop/actions/runs/48938802951
- 現在のGit認証はcontents操作には使えるが、Actions再実行は `Resource not accessible by personal access token` (403)。
- CUAのブラウザアクセスホストも利用できず、マスターへ「Re-run failed jobs」を依頼した。
- GitHub Release草案（ID 479206830、tag_name v0.5.0）を用意し、再実行成功を確認するまで公開を保留した。
- マスターによる再実行（attempt 2）が成功。初回の失敗を隠さず記録し、テストコードはこのリリースでは変更していない。
- mainと公開タグを動かさず、この進捗記録と机はdevelopへ保存する。

## 正式公開・最終照合

- 2026-12-12 06:07:47 UTC（15:07:47 JST）公開：https://github.com/zuntan/tabletop/releases/tag/v0.5.0
- Release ID：479206830。通常リリースとして公開。公開タグ/mainは9997883に固定。
- GitHubの配布ZIP検証CIは再実行成功。タグからのnpm ci・通常/Pagesビルド・単体テストが成功して添付された実物を取得。
- ZIP asset ID：868851949、SHA-256 asset ID：868852020。
- ZIP：15,759,755 bytes、1,256 entries。
- SHA-256：`e32054c56b5162355aa9d1d969bee979cfa72a1f3b8836aa6909a5aa77da148b`。
- CI ZIPと最終ローカルZIPの全ファイル内容・release-infoが一致。UTCで作ったローカルZIPとはZIP全体のSHA-256も一致。
- 実際のCI ZIPを展開し直し、既にnpm ci済みの同一依存環境で通常ビルドとMCP接続・保存読込を再確認。Aboutは `Tabletop 0.5.0 (9997883)`。独立3ボタン、ベル/▲非表示、ブラウザエラー0件を確認。
- 公開後の認証なしダウンロードも、検証済みの草案添付物とバイト単位で一致。
- 公開Pagesも同じバージョン・コミット、英語ガイド774個、ブラウザエラー0件。
- 最終ログ：`/tmp/tabletop-v050-ci-asset-{build,smoke}.log`、`/tmp/tabletop-v050-public-pages.log`、`/tmp/tabletop-v050-public-verification.json`。
- 接続復旧テスト8件の独立再確認も成功。初回CI失敗箇所のサーバー側切断完了待ちの安定化は未変更で、将来同様の失敗が出た場合の調査対象として記録する。
- 開発机を完了/チェック済みに更新して保存。最終記録はdevelopへコミット・pushする。
