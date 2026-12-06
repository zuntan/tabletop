# Opening a desk and connecting AI

Explicitly distinguish an AI-connected desk from a human-only desk. Do not infer this from whether it is the first launch.

- `desk_browser_open({mode:"connected"})`: for an authorized new connection or manual pairing. First open additional pairing with `desk_pairing_open({confirm:true})`. Existing desks stay connected. For recovery, use the privately retained secret record.
- `desk_browser_open({mode:"standalone"})`: opens an empty desk without passing credentials. No pairing window or release is needed. Existing connections remain active.

Use `desk_connections()` to inspect each target's `deskId`, name, colors and connection state. **Every per-desk tool requires deskId, even when there is only one desk.** There is no current desk or inferred fallback. Examples: `desk_summary({deskId})`, `desk_execute({deskId,operations:[...]})`. Resolve conversational references such as “the original desk” from context; ask if ambiguous.

A successful launch request only means it was sent to the OS. An existing `browserConnected:true` does not prove the additional desk connected. Verify it in the connection list and privately retain the record from `desk_pairing_info({deskId})`. Automatically named new desks use the initial UI language (for example, Untitled and Untitled(2)); loaded names and explicitly supplied names remain unchanged.

Standalone desks use browser upload/download. Server Save/Load and server loading through desk links require an authenticated connection. AI cannot operate an unconnected desk. Leave closing standalone desks to the human.

For a manual standalone launch, open the server's `/?connect=off` without credentials. Do not reuse a token-bearing URL.

Human Ctrl+C/Ctrl+V can transfer objects between connected desks. Copy does not register data with the server. Only when the destination's local clipboard marker does not match does it query other tabs through MCP for the same marker. If unavailable, it falls back to ordinary text/image paste. AI copying between desks still uses individual read/edit tools.

The Pages edition is statically served and does not connect to AI or MCP. An open Pages tab is not an operation target in `desk_connections`. Treat it separately; do not open pairing and connect it without authorization.

## If the MCP tools themselves are unavailable

Check the agent's MCP configuration, initialization errors and startup logs. A missing MCP configuration or a failure to launch the process is distinct from an unavailable HTTP listener. See INSTALL.md or INSTALL_en.md for installation troubleshooting.

## If the HTTP port is occupied or the listener is unavailable

Tabletop keeps its stdio MCP tools available after an HTTP startup failure, including `EADDRINUSE`. Inspect `desk_connection_info`: `network.listening`, `network.lastError` and the attempted `port`. While offline or changing listeners, the connection URL is null and bootstrap is not ready. Do not construct or open that port's URL: another process may own it.

For an independent new desk, obtain a human request and use `desk_port_set({port:4318,confirm:true})` to retry an approved available port without restarting MCP. The same port can also be retried once it becomes free. Success means it is actually listening. After a failed retry, inspect status before choosing the next action. Then use the normal approved pairing and browser-opening procedure.

For an existing tab, recover its original host/port and restore its exact privately retained pairing. Do not reload an unsaved tab. Connected or registered desks prevent port changes; do not release them without human approval. Operate other servers' desks from their owning agents, and do not terminate existing processes by guesswork. `TABLETOP_PORT` sets the next startup's port; the runtime tool does not change that environment setting.
