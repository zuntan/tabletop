# Release notes

[日本語](../release-notes.md) · [Guide](README.md)

## v0.5.1

The Browser Edition (with MCP) is now available as a prebuilt npm package.

### Install from npm

- The package is [`@zuntan/tabletop`](https://www.npmjs.com/package/@zuntan/tabletop). With Node.js 22.12 or later and npm installed, no source checkout, `npm ci`, or build step is needed.
- Register `npx` as the MCP command with arguments `-y @zuntan/tabletop@0.5.1`. For a permanent installation, run `npm install -g @zuntan/tabletop@0.5.1` and use the `tabletop-browser` command.
- The package includes the browser UI, MCP server, verified runtime dependencies, help, artwork and license notices. The first download needs network access. Node.js and a browser are not bundled.
- Source ZIP installation remains available. See the [installation guide](../../INSTALL_en.md) for details.

### Updating

- Save your desks and stop the affected MCP server first. Change the pinned npm version or reinstall the package, then restart MCP and reopen the browser UI. There is no autosave.
- UI behavior, MCP APIs, authentication and desk-file compatibility are unchanged from v0.5.0.

## v0.5.0

This update makes long cards easier to read while keeping them enlarged.

### Wheel navigation

- Normally, the wheel zooms and Ctrl+wheel scrolls vertically. During mouse text selection, these roles switch: the wheel scrolls and Ctrl+wheel zooms.
- Hold Shift during a zoom gesture for finer zoom adjustments.
- Vertical scrolling follows smoothly and stops when Escape ends text selection or a new interaction begins.
- The operation hint follows normal, mouse text-selection and touch text-selection modes. As before, touch text selection keeps canvas movement and zoom disabled.

### Fit controls

- All, Fit selected and Width are now three independent buttons with icons.
- All shows the entire desk regardless of selection. Fit selected requires at least one selected object; Width requires exactly one.
- Width fit centers the target horizontally and starts at its top so reading can continue down the card. Lines and callouts attached to pins use their displayed positions.
- The bell button and the adjacent ▲ button are now hidden.

### Updating

- Save your desks before updating. Run `npm ci` and `npm run build`, then reopen the browser UI. There is no autosave.
- Existing desk files and MCP APIs remain compatible.

## v0.4.0

This release makes it easier for people and AI agents to refer to the same search results and text locations. It also improves recovery from listening-port conflicts when multiple agents use Tabletop.

### Shared search lists

- The Search sidebar now has Search 1, Search 2 and Search 3. Each retains its own search results or agent-provided text ranges. Numbered rows let you refer to an item such as “item 3 in Search 2.”
- All three lists are shared between the user and AI; slots have no fixed ownership. Ordinary searches still run with Enter or the Search button.
- The new `desk_text_list_get` tool reads the executed query or custom title, items, selected row and each item's current validity. It does not expose a query that is still being edited.
- Setting an agent list opens Search and its numbered tab without moving the camera or selecting a result. Choosing a Markdown row selects text only when the stored text still matches at the original positions; otherwise it focuses the card. Mermaid and Wireloom rows show source excerpts and focus the diagram card.
- Lists are temporary, are not saved in desk files, and contain up to 200 items each. Ordinary card edits do not automatically rerun a search.

### Connections and recovery with multiple agents

- MCP now remains available when its HTTP/WebSocket listener cannot start, including when another process occupies the port. Inspect the listener status and failure details with `desk_connection_info`.
- With a human request, `desk_port_set` retries the same port or an explicitly selected alternative without restarting MCP. Ports are not selected automatically, and another process's desks do not need to be stopped.
- Connection URLs are withheld while offline or changing listeners. Browser launch, new-pairing acceptance and pairing restoration are refused in those states, preventing misleading connection URLs and leftover registrations from failed recovery.
- Fixed LAN shutdown, listener recovery and handoff-ticket invalidation so connection handling follows the resulting network policy.
- The existing arrangement of one listening port and multiple desks per MCP process is retained. Registered desks continue to prevent port changes.

### Dependency maintenance

- Updated DOMPurify, used by Mermaid, from 3.4.17 to 3.5.1 to incorporate published security fixes.

### Updating

- Save all desks and stop the affected Tabletop MCP server before updating. Run `npm ci` and `npm run build`, restart MCP, and reopen the browser UI. Update both MCP and the browser UI for the new search-list features. There is no autosave.
- **MCP API change:** `desk_text_list_set` requires `listNumber` (1–3) for both set and clear. Existing calls that omit it now fail validation; update them to match the new tool definition. Omit the number from `desk_text_list_get` to retrieve all three lists.
- Recover an existing tab on its original host/port with its exact pairing record. Opening a new desk on another port does not reconnect that tab. Do not reload an unsaved tab.
- The authentication scheme is unchanged. Existing desk files still load.

## v0.3.1

This maintenance release fixes issues found during code review and improves saving, loading and MCP communication.

### Saving and loading

- Fixed desks with many distinct embedded images failing to reopen after saving. ZIP entry checks now match the desk limit of 3,000 objects.
- Fixed unused image information on text and shapes making saved desks unreadable. Similar files produced by older versions can also be loaded.
- Fixed display updates failing after loading a desk with no pin series. Adding series beyond the supported limit is rejected before it makes the desk unsavable.
- Aligned ruler and clear-folder member limits with the overall object limit.
- Fixed recent-desk history being overwritten by another tab, and alignment reference clicks leaving a visual position offset.

### MCP communication and connections

- Updated the WebSocket dependency `ws` to 8.23.1 to address memory exhaustion from queued automatic Pong responses ([GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr)).
- Fixed unresponsive desks blocking connection lists, read-only sharing and cross-desk paste. Large transfers keep waiting while relevant progress is received.
- Fixed Data URL-like strings in text and diagram sources being changed during transfer.
- Added deadlines for receiver setup, writes and final verification, and prevented stale data delivery after cancellation or disconnection. Also fixed stalled reverse-direction transfers and failures when starting a transfer immediately after cancellation.
- Reject connection release and handoff during save/load operations, and discard temporary transfer data on disconnect. Fixed malformed input and disconnect exceptions that could terminate the MCP server.
- Fixed saving, loading and cross-desk paste over HTTP LAN connections when a browser API is unavailable.
- Oversized text-list reads now ask for fewer cards instead of exceeding the communication limit.

### Updating

- Save all desks and stop the affected MCP server before updating. Run `npm ci` and `npm run build`, restart MCP, and reopen the browser UI. There is no autosave.
- Update both the MCP server and browser UI to receive all communication fixes. The authentication scheme and desk format number (1) are unchanged.
- Existing desks still load. Desks with large ruler or clear-folder groups may not load in older versions; keep a pre-update copy if you may return to an older build.
- A transfer timeout can leave the operation outcome uncertain. Inspect the desk before retrying. Operations are not replayed automatically.

## v0.3.0

This release makes it easier to arrange multiple cards and work with text and images. It adds multiple-selection properties, alignment tools, search, fill tones and original-resolution image trimming.

### Arrange selected objects

- Edit Properties for multiple selected objects. The panel shows fields editable for all targets, with `---` for differing numeric values and `#------` for differing colors. Only the changed field is applied, with one Undo for the whole change. Content such as text and URLs is still edited individually.
- The Align sidebar groups edge and center alignment, even center or gap spacing, and matching widths and heights. The selection bounds are the default reference. While Align is open, click an already-selected object to keep it fixed as the reference.
- Fit frame to text adjusts each selected text card to its own content. Ownership and connection constraints are respected; unsupported targets are not detached or forced into place.
- When drawing a line or dragging an endpoint, Ctrl constrains its direction to horizontal or vertical; Ctrl+Shift uses 15-degree steps. Alt bypasses snapping while keeping the angle constraint.

### Search and text selection lists

- Search card text and Mermaid/Wireloom sources in the Search sidebar. Run a case-insensitive search with Enter or the Search button. Up to 200 results show the card kind, ID and surrounding text.
- Click a result to move to its card. Markdown text is selected for copying if the stored text still matches at those positions. Mermaid and Wireloom results show source excerpts and focus the diagram card; they do not select text inside the diagram.
- An AI can also provide a titled list of arbitrary text ranges, without using a keyword search. The list is temporary and is not saved with the desk. Clear returns to the normal search field.

### Fill tones

- Choose preset dots, stars, triangles, diamonds, hearts and lines from Tone in the toolbar or Properties. Presets include their spacing and size.
- Fill supplies the base color; outline supplies the pattern color. Fill transparency affects only the base, leaving the marks visible. Choose the solid preset to remove the pattern.
- The format eyedropper also transfers tones. They support saving, copying, Undo and PNG/PDF export.

### Trim images at their original resolution

- Trim sits between Image and Cutout. Open one image card in the dedicated editor and cut a rectangle into a PNG using the original pixels, independently of desk zoom or card size.
- Hold Ctrl while creating a selection to make it square. Apply trim repeatedly and use the editor's local Undo. Final confirmation adds a new card or replaces the original as one desk operation.
- Transparency is preserved. Images retaining cutout information are excluded. External-image restrictions or output limits produce an error in the editor.

### Camera and zoom

- Opening Camera with a selection smoothly fits the targets before showing the capture frame. Zoom out, Zoom in and 100% buttons also animate and retain repeated inputs.
- The minimum desk zoom is now 1% instead of 5%. Below 10%, the label shows one decimal place. The magnification button has a fixed width.
- For a normalized wheel input of 120, normal zoom uses ×1.12 or ÷1.12; Ctrl uses ×1.06 or ÷1.06 for finer control. Smaller inputs remain continuous and keep the point under the pointer in place. Reduced-motion settings apply zoom immediately.

### Updating

- Fixed a browser-side error when a pending operation completed after MCP disconnected. Replies for an old connection are not sent after disconnection or through a replacement connection.
- Updated the transitive MCP dependency `cross-spawn` from 7.0.6 to 7.1.2 to address the [Windows batch-command injection advisory](https://github.com/advisories/GHSA-ghv9-86vm-4v8m).
- Save all desks and stop the affected MCP server before updating. Run `npm ci` and `npm run build`, restart MCP, and reopen the browser UI. The new text-list tools, tones and 1% camera commands also require the updated MCP server. There is no autosave.
- The desk format number remains 1. Existing desks still load, but older builds may not accept desks containing new settings such as tones. Keep a pre-update copy if you may return to an older version.

## v0.2.0

This release improves working with text on cards and adds Wireloom cards for describing UI wireframes as text.

### Wireloom and diagram editing

- Create a dedicated Wireloom card, edit its DSL source, and display the UI sketch as SVG, including Japanese and English labels and accent colors.
- Wireloom is pinned to 0.7.0. Tabletop adds approximate full-width character metrics and explicit body-text wrapping with `text "A longer notice" width=240`. This width attribute is a Tabletop extension.
- Mermaid and Wireloom editors now have an eye button: hold it to preview the draft diagram in the source field, then release to return to the source. Previewing alone does not change the desk.
- Both source editors use the displayed card height, clamped to 160–480 pixels and reduced further when needed to fit the screen.
- Mermaid now has an icon representing connected diagram nodes.

### Markdown and text selection

- Added Markdown tables, task lists and automatic HTTP(S) links. Click task checkboxes to toggle them; changes are saved and undoable.
- Long-press a card's rendered body to select and copy text in place. Ctrl/Command+A selects the card's text; Esc or a click outside ends text selection. Delete/Backspace does not delete the card while in this mode.
- Copying complete links, images or checkboxes retains their URLs, references or checked state as Markdown notation. Partial link selections copy only their text.
- AI can also select all text or a character-position range in one card for you to copy. The selection is temporary and does not edit the document.
- A dash-dot frame distinguishes text selection mode from normal card selection.

### Image references and fonts

- Markdown can reference external images and images, SVGs, Mermaid/Wireloom diagrams, QR codes and other supported image objects on the same desk. Use `![alt](tabletop://./OBJECT_ID)` for a same-desk reference.
- External images remain URL references. Host restrictions or offline use may prevent display or PNG/PDF export; unavailable images use a fallback.
- Desk appearance settings now select the Markdown body font and priority font-family lists for sans-serif, serif and monospace. Code and the Markdown source editor use the monospace list.
- Font settings are saved with the desk and support Undo/Redo. New desks inherit the last-used font preferences.

### Arranging objects

- Added Bring forward and Send backward. These cross the nearest overlapping layer while preserving the relative order within the selection.
- Paper order inside a clip can change even when the papers do not overlap. Ordering also handles clip/paper mixed selections, ruler groups and clear folders.
- Larger on-screen cards and other eligible objects show eight resize handles at corners and edge midpoints. Small on-screen objects keep the bottom-right handle. Corners change both dimensions; edge midpoints change one dimension.

### Fixes and updating

- The application version announced during MCP initialization now comes from `package.json`, matching About.
- Updated the transitive Hono dependencies used by the MCP SDK to patched versions, resolving the reported dependency audit findings.
- Existing desks still load. The desk format version is unchanged, but older builds may reject desks containing new object types or settings, including Wireloom cards.
- Character metrics and wrapping are approximate. Font changes can affect wrapping and required height; adjust card frames as needed. Diagram fonts remain independent of Markdown body font settings.
- Save all desks and stop the affected MCP server before updating. After fetching the new version, run `npm ci` and `npm run build`, restart MCP, and reload the browser UI. There is no autosave.

## v0.1.2

Fixed generated license changes blocking Git updates after a build on Windows.

- Normalized license generation inputs, outputs and line endings used for the lock-file verification hash to LF.
- Added Git line-ending rules to prevent unnecessary generated changes across Windows and Unix checkouts.
- Application features and the desk file format are unchanged.

### Updating from an older version

Changes already generated by an older build must be restored before fetching the fix into your working tree. If changes under `public/licenses` block a pull, first check that you have not edited those files yourself, then run:

```sh
git restore -- public/licenses
git pull --ff-only origin main
npm ci
npm run build
```

`git restore` discards uncommitted changes in that directory. Review other local changes separately. Save your desks and stop the affected MCP server before updating. Restart MCP and reload the browser afterward. For updates to a specific release tag, see [INSTALL](../../INSTALL_en.md).

## v0.1.1

Tabletop now supports Japanese and English UI, with English documentation and a separate English tutorial desk.

### English support

- Menus, Properties, dialogs, notifications and errors are available in Japanese and English. Switch from Menu → Language.
- On first use, a Japanese browser starts in Japanese; other browser languages start in English. Your choice is remembered in the browser.
- Added English README, installation instructions, user guides and a separate tutorial desk file.
- Standardized AI-facing descriptions and help in English. You can still talk to your AI in Japanese.
- Added VACANT LOT, WORK IN PROGRESS and TEMP AREA sign props. The Japanese designs remain available.

### Stamps

- Converted fixed stamp lettering to SVG outlines to reduce font differences and missing glyphs. Japanese lettering remains part of the design.
- Added GOOD, BAD, CAUTION, DANGER and Excellent, bringing the menu to 38 designs.
- Refined date placement, weight, spacing and divider lines. Excellent now fits inside a card with its date, even when tilted.
- Moved Add date below the large preview. Click the preview itself to apply the stamp. Turning the date off leaves the artwork unchanged.

### Editing improvements

- Added Fit frame to text below the card text input in Properties. It adjusts height to the content and padding while keeping width and font size. With Snap on, height rounds up to the snap interval.
- Initial sticker choices are now a red circle in column 1 and a green star in column 2. Existing stickers are unchanged.
- Fixed palette headings after a language switch and localized the web-page placeholder used in image exports.
- Made README diagrams readable on dark backgrounds.

### Existing desks and updating

Switching UI language does not translate saved text, names or stamp artwork. The desk file format is unchanged, and existing desks remain usable. Stamps keep their IDs and render with the updated designs.

Save your desks before updating, and update both Tabletop and its browser UI. There is no autosave. See the [documentation guide](README.md) for installation and updating.

## v0.1.0

Initial release.
