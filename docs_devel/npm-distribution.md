# npm初回配布（v0.5.1）

## 現在の状態

2026-12-12：npm公開・公開物の取得照合・隔離導入テストまで完了。公開名は `@zuntan/tabletop@0.5.1`。Linux/Windows・Node.js 22のCIも成功。日英導入手順と机へ結果を記録した。GitHubのmain/developへ反映済み。v0.5.1 GitHub Releaseも正式公開済み（最終タグ64ee7ef）。詳細は `release-v0.5.1.md` を参照。

以下の未公開・未コミット等の表記は、各作業時点の経過記録。

パッケージ名：`@zuntan/tabletop`、実行コマンド：`tabletop-browser`。ブラウザ版（MCPあり）を配布する。Tauriアプリ版とは分ける。

Node.js 22.12以降とnpmは利用者が導入する。インストール時のビルド、tsx、TypeScript、Vite、Playwrightは不要。

## 配布物の生成

```sh
npm run package:npm
npm run check:npm -- release-artifacts/zuntan-tabletop-0.5.1.tgz
```

- 通常画面をVite manifest付きで `dist/` へビルドする。
- Vite SSRビルドで内部TypeScriptを `dist-server/server.js` へまとめる。外部依存は外部のまま。実際のimportから直接の実行時依存を記録する。
- `npm-package/` を毎回生成する。公開用manifestはここだけに置く。ルートはprivate:trueのままとし、誤ってソース全体をpublishしない。
- Vite manifestの生成出力と、Git追跡済みpublic/help等を許可リストにし、ファイル単位でコピーする。未追跡publicファイル等を含めない。npm配布物を作るメンテナー環境にはGitが必要。利用者のnpm版起動や、通常のGitなしソースZIPビルドには不要。
- 実行時の直接依存をロック済みの版へ固定し、縮小したルートと元の依存ロックからnpm ciで実行時依存を配置する。bundleDependenciesでその依存閉包をtarballへ同梱する。利用者側で推移依存を再解決しない。
- install/postinstall/prepublish等のスクリプトを公開manifestに含めない。
- 実行時node_modulesは同梱する。開発用のnode_modulesとNode.js本体は同梱しない。
- npm packの結果はrelease-artifactsへ出す。npm publishは今回実行しない。

## 既存のブラウザ版との共有

MCP API・認証・待受・机ファイル形式は変更しない。生成server.jsから見た画面・package.json・docs/help・public/propsの相対配置をソース版と揃える。任意のcwdから起動でき、利用者のソースツリーを参照しない。

## 検証

check:npmは、まず元ロックから独立にnpm ciした参照依存の配布対象と第一者入力から、tarball全体のパス・SHA-256を照合する。生成用npm-package/を必要としない。照合後に一時ディレクトリへtarballをインストールし、npm exec（npxと同じ起動経路）で公開用コマンドを起動する。利用者の机には触れない。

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

## レビュー修正（be88479にコミット済み）

初回Astra 6.2でP2が4件、Astra 6.3再レビューで追加P2が1件。全5件を修正し、Astra 6.3の最終再レビューは指摘0件。

1. 同梱依存の内容：生成用ロックのメタデータ比較をやめ、独立したnpm ciとnpm packの配布対象を参照に、候補tarballの全4,312ファイル（依存3,921）のパス・SHA-256を比較。開発専用tar 8.1.7を追加。実行時依存には含めない。
2. 未追跡の第一者ファイル：Vite manifestとGit追跡済み入力の明示リストでコピー・照合。未追跡public/draft.tabletop、help/private.env、server/private.pemを除外する回帰が成功。
3. コミット表示：Aboutを版＋buildCommitのコミットと完全一致で確認。現在の810dba3で作り直した候補が成功。公開候補は修正のコミット後に再生成する。
4. CI：PR/pushのpathsフィルターを撤去し、index.html・tsconfig・LICENSE等の変更も検証対象にする。
5. ライセンス集約：補足ディレクトリの全列挙をやめ、固定10件だけを取り込む。未指定draft.txtの追加前後で出力が不変である回帰が成功。

同じ版の依存JS差し替え、余分な秘密ファイル、ファイル欠落の各tgzを拒否する回帰を追加。生成用npm-package/を退避したままで、全ファイル照合と50ツール・ヘルプ・素材・ブラウザ接続・保存読込・Aboutの完全一致・ブラウザエラー0件を確認した。

レビュー修正後の単体490件が成功。最後のライセンス修正に関する回帰4件も成功。最終状態の全単体も490/490件成功。
Windows・Node.js 22 CIは未実行。同一候補をWindowsで説明書どおりnpxから起動する実測も未実施。修正はbe88479にコミット済み。未push・未公開。

今後の「師匠」はユーザー指定によりAstra 6.3とする。実装本体fe1b53e、記録810dba3は維持する。

レビュー修正5件のカードへコミット済みチェックを付け、v0.5.0開発机を保存。CI確認はpush後に実施する。


## push・CI確認（2026-12-12、記録は未コミット）

feature/npm-distribution の9146effをoriginへpushした。最初はGitHubトークンのWorkflows権限不足で拒否されたが、ユーザーが設定を変更した後の再試行で成功した。

CI: https://github.com/zuntan/tabletop/actions/runs/48950223685

- ubuntu-latest / windows-latest、Node.js 22.23.5で両ジョブ成功。
- 各OSで生成したtgzを隔離導入し、全4,312ファイル（依存3,921）の内容照合、50ツール、ヘルプ・素材、ブラウザ接続、保存読込が成功。ブラウザエラー0件。
- Aboutは両OSとも Tabletop 0.5.1 (9146eff)。Windowsでは確認完了まで数分を要したが正常終了。
- 手元も9146effから再生成し、Linux / Node.js 24.22.3でcheck:npm成功。
- 手元候補: release-artifacts/zuntan-tabletop-0.5.1.tgz
- SHA-256: eeb25d2e78db4b6858827505a99f661568909b7e3854b9cfab7fb064208be738

CIでは各OSで別々に生成した候補を検証しており、同一tgzの両OS検証ではない。公開時認証・npm公開・公開レジストリからの実導入確認は未実施。机も更新・保存した。この確認記録と机の変更は未コミット。


## npm初回公開の実行（2026-12-12）

ユーザーの承認後、最終候補eeb25d2e78db4b6858827505a99f661568909b7e3854b9cfab7fb064208be738を公開。npm login済みアカウントzuntanを確認し、dry-runも成功。対話的なWeb二要素認証をユーザーが完了し、npm publishは終了コード0、`+ @zuntan/tabletop@0.5.1`を返した。初回非対話実行はEOTPで終了したため、対話実行へ切り替えた。

公開直後はnpm viewが404。npm accessはpublic、stage listは空。再公開せず、配布開始を待っている。公式には公開時スキャンに通常約5分、15分以上かかる場合もあると説明されている。
https://github.blog/changelog/2026-07-28-npm-publish-time-malware-scanning-and-dual-use-metadata/

認証URL・トークンは記録しない。レジストリからの取得・照合・実導入確認は配布開始後に実施する。この記録は未コミット。


### npm公開物の取得・実導入確認：成功

https://www.npmjs.com/package/@zuntan/tabletop

latestは0.5.1。メタデータの公開時刻は2026-12-12 08:25:22 UTC（17:25:22 JST）。その後もしばらくtarball本体は404だったが、待機後に通常の`npm pack @zuntan/tabletop@0.5.1`で取得成功。認証後の公開コマンド再実行・版変更・再アップロードは行っていない。

取得物は公開前候補とバイト単位で一致。SHA-256はeeb25d2e78db4b6858827505a99f661568909b7e3854b9cfab7fb064208be738、npm shasumはd10c5fbea720737a894c7097a701345bc0d6f7e5。

取得したtgzをLinux / Node.js 24.22.3の隔離環境へインストールし、check:npmが成功。全4,312ファイル（依存3,921）照合、50ツール、ヘルプ・素材、ブラウザ接続、保存読込、About `Tabletop 0.5.1 (9146eff)`が成功。ブラウザエラー0件。ログは/tmp/npm-registry-install-check.log。

日英INSTALLの「提供予定・未公開」を公開済みの案内へ更新。机も更新・保存済み。CI確認記録、公開記録、導入手順更新、机の変更は未コミット。GitHubのmain/developへのマージ、v0.5.1タグとGitHub Release作成はこの作業では行っていない。


## GitHub反映用の記録整理（825c3b8にコミット済み）

日英INSTALL、CI・npm公開記録、v0.5.0開発机をコミット対象として整理。導入手順のソースビルド例は、存在しないv0.5.1タグを使わず、公開済みv0.5.0タグとnpm版0.5.1を明確に区別した。公開済みnpmパッケージの差し替えは行わない。

導入手順・公開記録・机を825c3b8へコミット済み。机の完了カードへ✔を付け、コミット番号を記録して再保存した。
