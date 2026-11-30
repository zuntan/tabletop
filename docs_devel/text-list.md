# Search and arbitrary text lists (v0.3.0)

The Search sidebar shares one transient result list between human search and agent-supplied ranges. It changes no document objects, saved format, revision or Undo history.

## Human search

Enter or Search runs a case-insensitive literal substring search. Editing the query does not search automatically. Markdown cards use `textPositionMap` logical displayed text; Mermaid and Wireloom use raw source, including syntax-error sources. Other object types are not searched. Results follow the unfiltered object-list order (reverse scene order), then UTF-16 text position. Matches do not overlap.

The first 200 matches are retained. Finding a 201st match displays the truncation notice. Search yields between cards and can be superseded by clearing, a newer search, an agent list or a document replacement. The list is a snapshot and never automatically reruns after ordinary edits.

Rows show a small full-ID tooltip, kind, context and highlighted original text. Selected rows use a separate blue background. Only omitted sides have ellipses; context and unusually long highlights are bounded and the compact row shows up to three lines.

## Following a row

Each click exits the previous text range, selects the target card and fits it into view. After the camera finishes, Markdown enters native text selection only when the current text at the same offsets equals the stored original string and the existing range mapper accepts the boundaries. Changes elsewhere do not prevent selection. Missing/out-of-bounds text, partial checkbox/image atoms and split graphemes result in card focus only, without expanding or relocating the range. Diagram rows always focus only.

The latest click wins; cancelled flights never activate an old range. Clear removes the list, heading and native range, restores an empty query box and keeps the normal card selection. Deleted cards remain as disabled rows; ordinary Undo can restore them. A changed `documentGeneration`, including LOAD and replacement Undo/Redo, clears the list and read tokens.

## Agent interface

`desk_text_list_read({deskId, ids})` reads up to 200 supported cards and returns `documents` containing `id`, `kind`, `text`, `length`, `contentToken`, `offsetUnit: "utf16"`, `endExclusive: true` and atomic ranges. Diagram coordinates are raw-source positions; Markdown coordinates are displayed-text positions. Large replies must fit the bridge message budget; read fewer cards when requested.

`desk_text_list_set({deskId, action: "set", title, items})` accepts up to 200 entries:

```json
{"id":"card-id","start":12,"end":24,"contentToken":"token-from-text-list-read"}
```

All items are validated before replacing the list. Read tokens are specific to this interface and become invalid when the source/logical text changes or the document is replaced. The stored string uses original spelling even when human search ignored case. Invalid ranges, surrogate splits and stale tokens reject the entire input. Native-selection restrictions are checked later at click time, so nonselectable partial atoms can still be listed.

Agent lists retain supplied order, replace the search box with the supplied plain-text title, and open the Search tab without selecting a card or moving the camera. `action: "clear"` accepts no title or items. Read is available in thinking mode; set/clear is refused there and while human editing/gestures are active. Existing `desk_text_select` token checks remain unchanged.

## Implementation and verification

- `text-list.ts`: literal matching, original positions, bounded context and result cap.
- `text-list-input.ts`: shared bridge/MCP validation.
- `text-list-panel.ts` / `text-list.css`: transient list, token registry, controls and race-safe focus/selection.
- `sidebar.ts`, `main.ts`, `model.ts`, `server.ts`: sidebar and protocol integration.

Build before browser tests, which serve `dist/`:

```sh
npm run build
node --import tsx --test tests/text-list.test.ts
node --import tsx --test tests/text-list.e2e.ts tests/sidebar.e2e.ts tests/ai-text-selection.e2e.ts
```

New MCP tool registration requires restarting the existing daemon. Update the browser only after saving the desk, and restore the saved file into the refreshed connected desk.
