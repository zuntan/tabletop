# Desktop tabs and .tabletop files

Paths refer to the computer running the app. Confirm the intended file and use a new tab when preserving the current desk matters.

- `desk_open` opens a new active tab assigned to this connection. Omit path for a blank desk or provide an absolute path to a .tabletop file. Use the returned deskId. A file already open in another tab cannot be opened again.
- `desk_save` writes the active assigned desk. Provide deskId and exactly one of path or filename. Prefer an absolute path. For filename use a simple name such as notes.tabletop under TABLETOP_SAVE_ROOT (default ~/.tabletop/saves). Only overwrite with explicit human permission, using path and overwrite=true. Check the returned path and revision.
- `desk_load` replaces the contents of the active assigned tab. Obtain explicit human confirmation and protect unsaved work first. Read `desk_summary`, then supply deskId, path or filename, confirm=true, expectedSessionId and expectedRevision from that summary. On mismatch, stop and review the current desk. Check missingAssets after opening or loading.
- `desk_pdf` exports to a PDF path. `desk_raster` exports a rendered image. Neither saves the editable desk. Use `desk_asset_read` to inspect a single image or rendered diagram.
