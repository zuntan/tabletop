# @zuntan/tabletop

**A shared visual desk for people and AI. 人間とAIの共有作業机。**

This is the **Browser Edition (with MCP)**. The browser UI and MCP server are already built. You need Node.js 22.12 or later and npm; no compiler, source checkout, `npm ci`, or build step is required.

これは **ブラウザ版（MCPあり）** のビルド済みパッケージです。Node.js 22.12以降とnpmを別途導入してください。利用者側のビルドは不要です。

## Connect your AI agent / MCP設定

Register the following stdio MCP server in your AI agent. The exact configuration format depends on the agent.

AIエージェントに次のstdio MCPサーバーを登録します。設定形式はエージェントによって異なります。

```json
{
  "mcpServers": {
    "tabletop": {
      "command": "npx",
      "args": ["-y", "@zuntan/tabletop@0.5.1"]
    }
  }
}
```

On Windows, use `npx.cmd` when the agent requires it. If the agent cannot find Node.js/npm, supply the absolute path to its executable. The first launch downloads the package and dependencies and needs network access. Run the command in a terminal first if your agent times out during that initial download.

Windowsでは、エージェントによって `npx.cmd` の指定が必要です。Node.js/npmを見つけられない場合は実行ファイルの絶対パスを指定します。初回はパッケージと依存のダウンロードに通信が必要です。初回取得でタイムアウトする場合は、同じコマンドを端末で一度起動してから登録してください。

The command starts an MCP server, not a chat terminal. Ask your AI to open a Tabletop desk; it opens the browser and pairs the intended tab. The HTTP browser URL is not the MCP endpoint. Do not open the listener to LAN unless you explicitly intend that.

起動されるのはMCPサーバーです。AIへ「Tabletopの机を開いて」と依頼してください。ブラウザ用のHTTP URLをMCP接続先として登録する必要はありません。

## Optional permanent installation / 常設する場合

```sh
npm install -g @zuntan/tabletop@0.5.1
```

Then configure `tabletop-browser` as the command with no arguments (`tabletop-browser.cmd` if needed on Windows). No administrator installation is necessary when npm is configured with a user-writable global directory.

この場合、MCP起動コマンドは `tabletop-browser`、引数はなしです。Windowsでは必要に応じて `tabletop-browser.cmd` とします。

## Updating / 更新

Save every desk before updating; there is no autosave. Stop the affected MCP server, change the pinned package version (or reinstall the global package), restart MCP and reopen the browser UI. Existing tab recovery requires its original host/port and its pairing record. Do not reload an unsaved tab.

更新前に全ての机を保存してください。自動保存はありません。対象MCPを停止し、指定バージョンを更新してから再起動・画面を開き直します。既存タブの復帰には元のhost・portとペアリング情報が必要です。

Package cache/install directories are not a place to save your desks. Use an explicit path with `desk_save`, or `TABLETOP_SAVE_ROOT` if you want a custom default save folder. Never share bootstrap URLs, tokens or recovery credentials publicly.

机はnpmのキャッシュやインストール先とは別に保存してください。MCP保存時にパスを指定するか、必要に応じて `TABLETOP_SAVE_ROOT` を設定できます。

## Links and licenses

- [Project / プロジェクト](https://github.com/zuntan/tabletop)
- [Documentation / ドキュメント](https://github.com/zuntan/tabletop/blob/main/docs/README.md)
- [Releases / リリース](https://github.com/zuntan/tabletop/releases)
- [Browser Edition without MCP / ブラウザ版 MCPなし](https://zuntan.github.io/tabletop/)

Tabletop is MIT licensed. Third-party notices are included in `dist/licenses/THIRD_PARTY_NOTICES.txt`; individual notices and the manifest are in `dist/licenses/`. The package does not bundle Node.js or a web browser.
