# v0.5.1 リリース検証

## 現在の状態

2026-12-12 17:58:19 JST、v0.5.1を正式公開。npm版、GitHub Release、公開Pagesの確認完了。main/タグは64ee7efに固定し、公開後の記録と机はdevelopへ保存する。以下は準備から公開までの経過記録。

## 範囲

ブラウザ版（MCPあり）のnpm初回配布。公開名 `@zuntan/tabletop`、起動コマンド `tabletop-browser`。既存ソースZIPも継続する。製品の操作・MCP API・認証方式・机ファイル形式は変更しない。

## 公開済みnpmパッケージ

- https://www.npmjs.com/package/@zuntan/tabletop
- 版0.5.1、元コミット9146eff。npm公開済み成果物は変更しない。
- SHA-256：eeb25d2e78db4b6858827505a99f661568909b7e3854b9cfab7fb064208be738。
- 公開物と候補はバイト単位で一致。Linux / Node.js 24.22.3で隔離導入、全4,312ファイル照合（依存3,921）、50ツール・ヘルプ・素材・画面接続・保存読込、ブラウザエラー0件。
- 事前CI：Linux/Windows / Node.js 22.23.5で成功。各OSの候補をそれぞれ生成・検証。
- 師匠Astra 6.3最終レビュー：全5件解消、追加指摘0件。単体490件成功。

## GitHubリリース準備

日英リリースノートと導入手順を更新。ソースZIP用タグはこれから最終コミットへ付ける。npm版との差分は公開記録・導入手順・リリースノート・机等の文書に限定し、既存npmパッケージの再公開はしない。

最新ブランチCI、通常/Pagesビルド、単体テスト、本番依存audit、タグのソースZIPとGitHub Pagesを確認して公開する。結果は後続の記録へ追記する。

## リリース直前のローカル確認

- 通常/Pagesビルド：成功（型検査・日英キー・ライセンス生成を含む）。
- 単体テスト：490/490成功。
- 本番依存npm audit：0件。
- 公開済みnpmの9146effからsrc、package/lock、scripts、public、docs/helpの差分なし。今回の追加は文書と机の記録。
- git diff --check：成功。

ログ：/tmp/v051-build.log、/tmp/v051-pages-build.log、/tmp/v051-unit.log、/tmp/v051-audit.json。

## 初回リリースCIの失敗と再実行

リリースCI 48953772460の初回は、ソースZIPの導入と両ビルド後、単体490件のうち`startup-port-conflict.test.ts:132`が失敗した。v0.5.0でも記録した、クライアントのclose後にサーバー側の接続除去が終わる前のポート変更が疑われるタイミング依存。同じテストは今回の手元全490件と、ZIP展開先の単独診断実行で成功。製品不具合と断定はしていない。

Actions再実行APIは現トークンでは403のため、ユーザーへ再実行を依頼。attempt 2の開始を確認。製品コード・テスト・タグの変更や検証の弱化は行わない。再実行成功を確認するまでGitHub Releaseは公開しない。

一時展開先の診断用テスト変更は配布ZIPの元ファイルへ戻した。

## 2回目失敗後のテスト安定化

attempt 2でも同じ132行が失敗。無変更の再実行を重ねず、ポート変更の副作用がない事前ガード`Connection activity is in progress`の場合だけ、最大3秒まで再試行するようテストを修正した。それ以外の結果は再試行しない。最初の本処理が意図した`Port change and rollback failed`を返すことも追加検証し、待受停止・2回目失敗・3回目復旧・旧チケット403の検証は維持した。

製品コード・公開済みnpmパッケージは変更しない。関連8件を5回繰り返して全40回成功、全単体490件も成功。ログは/tmp/v051-recovery-repeat.log、/tmp/v051-unit-fixed.log。修正を作業ブランチへコミットしてCI確認する。push済みv0.5.1タグの更新とGitHub Release公開はこの時点では未実施。

## タグ修正版の準備

ユーザーの「よきにはからえ」により、未公開Releaseのv0.5.1タグをテスト修正版へ更新して続行する。旧タグ先は02e7fb85acd9d9300e6118a74a61b9981bdccfa6。旧タグでの失敗したCI記録は維持する。

Node.js 22.23.5を一時キャッシュに取得し、関連8件と全490件が成功。既存のNode環境は変更していない。修正0f9f7c3はテストだけで、製品コードと公開済みnpm成果物は変更しない。

## 正式公開・最終照合

- 2026-12-12 08:58:19 UTC（17:58:19 JST）公開：https://github.com/zuntan/tabletop/releases/tag/v0.5.1
- Release ID：479317890、通常リリース・最新リリースとして公開。日英リリースノートを掲載。
- 最終タグ/main：64ee7efd9159b5431e901cf9d7b46b7347df6224。ユーザー承認済みの未公開タグ更新により、接続終了待ちテストの安定化を含む。旧タグCIの失敗履歴は維持。
- 最終リリースCI：https://github.com/zuntan/tabletop/actions/runs/48954644274 （成功）。GitなしのソースZIPでnpm ci、通常/Pagesビルド、全490件を検証し、草案へ添付。
- npm配布CI：https://github.com/zuntan/tabletop/actions/runs/48954644490 および https://github.com/zuntan/tabletop/actions/runs/48954644362 （同一最終コミット、両方ともLinux/Windows成功）。
- WindowsライセンスCIは02e7fb8で成功。その後の差分はテスト・文書・机のみで、ライセンス入力や生成器は変更なし。
- Pages：https://github.com/zuntan/tabletop/actions/runs/48954706689 （成功）。公開画面はTabletop 0.5.1 (64ee7ef)、ガイド774個、エラー0件。Actions権限変更後、こちらから手動更新を起動できた。
- 配布ZIP：15,784,593 bytes、1,268 entries。ZIP asset ID 869338326、SHA-256 asset ID 869338416。
- SHA-256：3db79e2408e24acc628d53875d5e7c79dd888516dd18291073009ad868e3bf08。
- 草案の実添付ZIPは、Gitなし環境でビルド・MCP接続・フィットボタン・保存読込・Aboutを確認したローカル最終ZIPとバイト単位で一致。ビルド後のタグ由来ファイル内容も不変。
- 公開後の認証なしダウンロードでも、ZIPとチェックサムの両方が検証済み草案添付物と完全一致。
- 公開済みnpm 0.5.1は9146eff由来の同一実物を維持。製品コード・実行時依存は最終タグと同じ。GitHubソース版の追加は文書・机と検証用テストの安定化で、npmの再公開は不要。
- 最終ログ・照合結果：/tmp/v051-final-source-{build,smoke}.log、/tmp/v051-final-public-pages.log、/tmp/tabletop-v051-ci-assets/verification.json、/tmp/tabletop-v051-public-verification.json。

机のリリース欄を完了へ更新・保存し、公開記録とともにdevelopへコミット・pushする。公開タグ/mainは動かさない。
