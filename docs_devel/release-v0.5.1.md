# v0.5.1 リリース検証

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
