# Search and arbitrary text lists (v0.4.0)

The Search sidebar shares three transient result lists (Search 1–3) between human search and agent-supplied ranges. Each slot independently retains a draft query, executed query or custom title, snapshot items and selected row. Thin numbered subtabs switch slots without moving the camera or restoring a native selection. It changes no document objects, saved format, revision or Undo history.

## Human search

Enter or Search runs a case-insensitive literal substring search. Editing the query does not search automatically. Markdown cards use `textPositionMap` logical displayed text; Mermaid and Wireloom use raw source, including syntax-error sources. Other object types are not searched. Results follow the unfiltered object-list order (reverse scene order), then UTF-16 text position. Matches do not overlap.

The first 200 matches per slot are retained. Finding a 201st match displays the truncation notice. Search yields between cards and can be superseded by clearing, a newer search, an agent list or a document replacement. The list is a snapshot and never automatically reruns after ordinary edits.

Rows show a stable 1-based item number, a small full-ID tooltip, kind, context and highlighted original text. Selected rows use a separate blue background. Only omitted sides have ellipses; context and unusually long highlights are bounded and the compact row shows up to three lines.

## Following a row

Each click exits the previous text range, selects the target card and fits it into view. After the camera finishes, Markdown enters native text selection only when the current text at the same offsets equals the stored original string and the existing range mapper accepts the boundaries. Changes elsewhere do not prevent selection. Missing/out-of-bounds text, partial checkbox/image atoms and split graphemes result in card focus only, without expanding or relocating the range. Diagram rows always focus only.

The latest click wins; cancelled flights never activate an old range. Clear removes the target list, heading and its native range, restores an empty query box and keeps the normal card selection. Deleted cards remain as disabled rows; ordinary Undo can restore them. A changed `documentGeneration`, including LOAD and replacement Undo/Redo, clears all three lists and read tokens. Clearing another slot never cancels the current slot’s selection or camera flight. A yielded search completes into its original slot without activating it; replacing or clearing that slot cancels older searches.

## Agent interface

`desk_text_list_read({deskId, ids})` reads up to 200 supported cards and returns `documents` containing `id`, `kind`, `text`, `length`, `contentToken`, `offsetUnit: "utf16"`, `endExclusive: true` and atomic ranges. Diagram coordinates are raw-source positions; Markdown coordinates are displayed-text positions. Large replies must fit the bridge message budget; read fewer cards when requested.

`desk_text_list_set({deskId, listNumber: 2, action: "set", title, items})` accepts up to 200 entries:

```json
{"id":"card-id","start":12,"end":24,"contentToken":"token-from-text-list-read"}
```

All items are validated before replacing the list. Read tokens are specific to this interface and become invalid when the source/logical text changes or the document is replaced. The stored string uses original spelling even when human search ignored case. Invalid ranges, surrogate splits and stale tokens reject the entire input. Native-selection restrictions are checked later at click time, so nonselectable partial atoms can still be listed.

Agent lists retain supplied order, replace the search box with the supplied plain-text title, and open Search plus the specified numbered tab without selecting a result or moving the camera. To search in a custom-list slot, clear it first. Required `listNumber` (1–3) applies to both set and clear; omission rejects rather than falling back to slot 1. `action: "clear"` accepts no title or items and does not change the active tab. Both return `listNumber`, `listId`, `createdRevision` and count. Read is available in thinking mode; set/clear is refused there and while human editing/gestures are active. Existing `desk_text_select` token checks remain unchanged.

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

New MCP tool registration requires restarting the affected Tabletop MCP process. How to restart that process depends on the AI client; a shared Codex daemon restart can affect other sessions. Update the browser only after saving the desk, and restore the saved file into the refreshed connected desk.

## Snapshot retrieval and shared-slot policy

`desk_text_list_get({deskId, listNumber?: 1|2|3})` returns one slot, or all three when omitted. The envelope contains session/revision, `activeListNumber`, `offsetUnit: "utf16"`, `endExclusive: true` and `lists`. Each list contains `listNumber`, `listId`, `createdRevision`, `mode` (`search`/`custom`), `query`, `title`, `count`, `cardCount`, `truncated`, `selectedNumber`, `searching` and `items`. Items contain `number`, `id`, `kind`, `start`, `end`, bounded `snippet` and `status` (`valid`/`changed`/`deleted`).

The returned query is the executed keyword, not the edited draft. A completed nonempty query (even with zero hits) or explicit custom `items: []` gets a new UUID and generation revision. Unused/cleared slots have null identifiers, query and title. An empty search clears the slot. Ordinary edits, row selection and deletion retain the original ID, numbering, excerpts and revision. `createdRevision` is only an age hint, never an invalidation rule.

Retrieval checks the current kind and entire original substring at the original positions. Missing IDs are deleted; changed kinds/ranges are changed. Valid ranges may still contain atoms or graphemes that cannot be selected, retaining the normal focus-only fallback. One current text map is built per distinct card, with no source-token issuance or LRU refresh/eviction. All three slots have at most 600 rows in total. Retrieval is read-only and available in thinking mode.

Slots have no enforced ownership, expected-list-ID check or overwrite confirmation flag. Follow a user-requested slot; otherwise prefer an unused non-active slot and consider asking before replacing a populated slot when all are busy. This is tool-description advice, not an API restriction. A failed set preserves lists and active tab.

For refinement: get the source slot, read the relevant cards with `desk_text_list_read` for fresh content tokens, then set another slot. Retrieval does not replace source reads or provide their content tokens.

## Review hardening

On search completion, cancel any pending flight and text selection owned by that slot’s old results before installing the new snapshot. Native text selection has a local generation counter; a slot may clear its own range only while both that generation and the original DOM range boundaries still match, so a later normal/agent text selection remains intact (even on the same card).

Retrieval and set validation cache only card kind, logical text and, for set, its content token. They do not retain the full per-character DOM position maps across cards. This keeps card-level reuse without accumulating hundreds of maps for a large list.
