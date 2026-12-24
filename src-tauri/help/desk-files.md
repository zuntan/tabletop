# Desktop tabs and .tabletop files

Use `desk_connection_info` to check the approved listener. A LAN listener forbids app-host file access, even if the client is on the same machine. Use the exact deskId from `desk_connections`. Confirm the intended file before copying and never automatically retry a transfer after losing the connection.

## Copies between the MCP host and the application (local or LAN)

- `desk_export` takes deskId and an absolute .tabletop path on the **MCP host**. It writes a copy of the active assigned tab. Pass expectedRevision from desk_summary. The app's current file path, recent history and saved state do not change. Overwriting an existing file requires explicit human permission and overwrite=true.
- `desk_import` reads an absolute .tabletop path on the **MCP host** and opens a new unsaved tab assigned to this connection. Use its new deskId and inspect missingAssets. The original tab stays open. The path is never the app's save target.
- Only the contents cross the connection. The archive limit is 250 MB. If the active tab, revision or assignment changes during transfer, check the current state before taking further action.
- `desk_pdf` without path returns a PDF as an embedded resource. `desk_raster` returns a PNG image. Neither marks the desk saved. A LAN listener creates no temporary image. `desk_asset_read` returns a single embedded image or rendered diagram. `desk_asset_import` accepts source.svg or source.dataUrl directly. These transfers require no app-host path.
- `desk_open` without path creates a new blank tab on either type of connection.

## Paths on the application host (loopback listener only)

- `desk_open` with an absolute .tabletop path reuses the active tab only when it is untitled, empty, at revision 0, has no file path, and is unassigned or assigned to this connection. Suspended assignments are protected. Otherwise a new tab opens. The opened desk is assigned to this connection. Use the returned deskId. A file already open in another tab cannot be opened again.
- `desk_save` writes the active assigned desk. Provide deskId and exactly one of path or filename. Prefer an absolute path. For filename use a simple name such as notes.tabletop under TABLETOP_SAVE_ROOT (default ~/.tabletop/saves). Only overwrite with explicit human permission, using path and overwrite=true. Check the returned path and revision.
- `desk_load` replaces the contents of the active assigned tab. Obtain explicit human confirmation and protect unsaved work first. Read `desk_summary`, then supply deskId, path or filename, confirm=true, expectedSessionId and expectedRevision from that summary. On mismatch, stop and review the current desk. Check missingAssets after opening or loading.
- `desk_pdf` with path writes a PDF. `desk_raster` also returns a temporary file path. `desk_asset_read` with exportFile=true creates an app-host copy. `desk_asset_import` with source.path reads under the app’s TABLETOP_ASSET_ROOT.
