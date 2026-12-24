# Connecting to Tabletop Desktop and choosing a desk

## Connect only when requested

1. Check `desk_connection_info`. If already connected, use the current session. If pending, wait for the human decision.
2. The human starts the desktop app. Running `tabletop --mcp` only starts the bridge. The default endpoint is `tcp://127.0.0.1:4318`. For another instance, confirm the intended port with the human and use `app_connection_set` with the complete URI copied from the intended app while disconnected. This changes only the current bridge.
3. Call `app_connect` once. The optional name is a display label. Immediately show the returned four-character code to the human for comparison with the app's approval dialog. The human approves in the app. Never use the code as a credential.
4. After approval, check `desk_connection_info`. On BUSY, rejection, expiry or disconnection, stop. Do not automatically retry or switch ports.

## Selecting a listener

- The status bar shows the active port or OFF. Click the port or use App settings → AI connection to copy the current URI. Changing the default address, port, TLS or certificate takes effect at the next launch. A temporary port never changes the default.
- Plain TCP is limited to loopback. For TLS use the complete `tls://IP:port#fingerprint` supplied by the human, including its 43-character public certificate fingerprint. For IPv6 put the address in brackets. If the fingerprint changes or the certificate expires, stop and verify the intended app. Never downgrade to TCP or guess addresses.
- Check `lan` in the approved connection info. A LAN listener always uses TLS and forbids access to files on the application host, even via loopback. Approval and tab assignment are still required.

## After a disconnection

An idle approved connection has no time limit. Losing the connection ends its approval. When asked to reconnect, pass the previous four-character code as `previousCode` to `app_connect` and tell the human the **new** code. The human reviews the previous code and proposed tabs in the dialog. Only still-open tabs that have not been reassigned or explicitly unassigned can return. Rejection leaves the previous proposal intact. An explicit disconnect in the app or an app restart discards it. If the previous code is unavailable, request a fresh connection and have the human assign the tabs. Check the desk state before doing more work. An interrupted edit may already have taken effect.

## Target an assigned tab

- Use `desk_connections` to list the desks assigned to this connection. An empty list can mean that no tab is assigned yet. The human assigns an existing tab in the desk header. Other agents may have their own tabs.
- Use the exact returned deskId. If the target is ambiguous, clarify it. Never infer an ID from a name. Use `desk_open` without a path for a new blank tab. Opening a file may reuse an empty tab (see topic desk-files).
- Inactive assigned tabs allow desk_summary, desk_context, desk_list, desk_get, desk_state, desk_settings, desk_selection and desk_changes. For edits, files and view operations the human must have the target tab active.
- On busy, reassignment, disconnection or a revision conflict, stop and check the current state before proceeding. Never replay an edit automatically. Respect the human's thinking mode.
- `desk_ui_get` returns the configured theme (light, dark or system) and effectiveTheme (light or dark). Only use `desk_ui_set` at the human's explicit request. It persists across all tabs and floating panels, including desks assigned to other agents. Desk wallpaper is separate.
