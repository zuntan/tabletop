# npm初回配布（v0.5.1）

パッケージ名：`@zuntan/tabletop`、実行コマンド：`tabletop-browser`。ブラウザ版（MCPあり）を配布する。Tauriアプリ版とは分ける。

Node.js 22.12以降とnpmは利用者が導入する。インストール時のビルド、tsx、TypeScript、Vite、Playwrightは不要。

## 配布物の生成

```sh
npm run package:npm
npm run check:npm -- release-artifacts/zuntan-tabletop-0.5.1.tgz
```

- 通常画面を `dist/` へビルドする。
- Vite SSRビルドで内部TypeScriptを `dist-server/server.js` へまとめる。外部依存は外部のまま。実際のimportから直接の実行時依存を記録する。
- `npm-package/` を毎回生成する。公開用manifestはここだけに置く。ルートはprivate:trueのままとし、誤ってソース全体をpublishしない。
- 明示した画面・サーバー・ヘルプ・SVG素材・ライセンス・説明書だけコピーする。開発机、ローカル設定、テスト、スクリプト、ソースを含めない。
- 実行時の直接依存をロック済みの版へ固定し、縮小したルートと元の依存ロックからnpm ciで実行時依存を配置する。bundleDependenciesでその依存閉包をtarballへ同梱する。利用者側で推移依存を再解決しない。
- install/postinstall/prepublish等のスクリプトを公開manifestに含めない。
- 実行時node_modulesは同梱する。開発用のnode_modulesとNode.js本体は同梱しない。
- npm packの結果はrelease-artifactsへ出す。npm publishは今回実行しない。

## 既存のブラウザ版との共有

MCP API・認証・待受・机ファイル形式は変更しない。生成server.jsから見た画面・package.json・docs/help・public/propsの相対配置をソース版と揃える。任意のcwdから起動でき、利用者のソースツリーを参照しない。

## 検証

check:npmは一時ディレクトリへtarballをインストールし、npm exec（npxと同じ起動経路）で公開用コマンドを起動する。利用者の机には触れない。

- 名前・版・bin・公開ファイル範囲、開発依存とパッケージのインストールスクリプトの不在
- 同梱依存が元ロックの版・integrityと一致し、利用者側で追加のregistry依存を解決しないこと
- MCP初期化・ツール一覧・ヘルプ・素材カタログとSVG取得
- ブラウザ接続・表示・Aboutの版
- 文書・素材の作成、保存、変更、読込
- ブラウザエラー、ソースのない別cwdからの起動

ログとスクリーンショットはtmp/npm-package-checkへ保存する。公開前にWindowsのコマンド解決も確認する。Linux実行だけでWindows成功とはしない。

## 配布方式の検証で見つかった点

最初の非同梱構成では、直接依存を固定しても推移依存encodeurlが元の2.0.0から2.0.3へ変わった。npm-shrinkwrapを明示的に同梱しても、この環境の消費側インストールでは同じ変化を検出した。依存の版・integrity検証を弱めず、実行時依存も同梱する方式へ変更した。

ブラウザ版のbin名はtabletop-browserとする。将来のアプリ版で想定するtabletop --mcpとグローバル導入時のコマンド名を衝突させない。npx @zuntan/tabletop@0.5.1 の指定は変わらない。

## 手元での実装・検証結果（2026-12-12）

- feature/npm-distribution、版0.5.1。未コミット・未公開。
- 公開前tarball：release-artifacts/zuntan-tabletop-0.5.1.tgz、約11.2MB（展開約34.9MB）、4,312ファイル、同梱依存113。
- 既存の単体488件成功。通常画面の型検査・ビルド、サーバービルド成功。追加検証スクリプトの型検査・git diff --checkも成功。
- Node.js 24.22.3 / npm 11.19.1 / Linuxで、最終tarballをソースのない一時ディレクトリへインストール。npm exec --offlineからtabletop-browserを起動し、50ツール、ヘルプ、SVG素材、ブラウザ接続、保存・変更・読込、About 0.5.1を確認。ブラウザエラー0件。
- 同梱依存の元ロックの版・integrityと、インストール後に追加のregistry依存がないことを検証。開発ツール・ソースへの依存なし。
- npm-package-check.ymlでNode.js 22・Linux/Windowsの同じ検証を用意。まだcommit/pushしておらず、CIは未実行。
- Aboutの19a6486は未コミット作業をビルドした時点の基点コミット。公開用成果物は最終コミット後に作り直す。
- 最終ログ：/tmp/tabletop-npm-final-{pack,check}.log。画面：tmp/npm-package-check/installed.png。
- npm login/publish、GitHubへのpush、リリース公開は行っていない。

## コミット状況

実装・導入手順・検証スクリプト・CIはfe1b53eへコミット済み。机の実装済みカードへチェックを付け、保存した。push・CI実行・npm公開は未実施。公開用tarballは最終ソースのコミット後に再生成し、版・コミット情報・動作を改めて確認する。
