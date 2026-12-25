# Basic operations and desk tools

[日本語](../authoring.md) · [Guide](README.md)

Place cards and images, arrange them and add marks while you think. The [English tutorial](tutorial.md) contains real tool examples.

## Look around

Normally, the wheel zooms and Ctrl+wheel scrolls vertically. Hold Shift while zooming for finer control. For a normalized input of 120, normal zoom uses ×1.12 or ÷1.12; fine zoom uses ×1.06 or ÷1.06. Smaller inputs remain continuous and smoothly preserve the point under the pointer.

Desk zoom ranges from 1% to 800%. Below 10%, the label shows one decimal place. Zoom out, Zoom in and 100% buttons also animate. Reduced-motion settings apply zoom immediately. Pan with Space+drag or the middle mouse button.

Three separate buttons at the bottom right remain visible: All, Fit selected, and Width. All always fits the entire desk. Fit selected fits one or more selected objects in both dimensions. Width is available for a single selection and matches the horizontal space, starting at the top of the object while leaving tall cards free to extend below the view. Center returns the view to the origin.

The top toolbar, right panel and bottom instructions each have their own collapse control. Hide them for more space and reopen them when needed.

## Place, select and move

Add cards and shapes with the toolbar. Import image files or drop them onto the desk.

Click to select, drag to move, or drag across empty space for a rectangular selection. Shift or Ctrl with a click or rectangle adds to the selection.

Drag a resize handle to change an item’s size. Larger items show eight handles at the corners and edge midpoints; small items show only the bottom-right handle. Corners change both dimensions, while edge midpoints change one dimension, keeping the opposite side fixed. Lock, object type and membership in a tool may restrict movement or resizing. Enter exact positions and dimensions in Properties. Bring to front / Send to back changes stacking. Delete removes selected items.

With multiple objects selected, Properties shows fields editable for all targets. Differing numeric values use `---`; colors use `#------`. Only the edited field is applied, with one Undo for the batch. Content such as text and URLs is edited individually.

### Keyboard and snapping

Arrow keys move the selection. Shift+arrow resizes a single eligible rectangle. Pins, clips, clear files, rulers and lines are not keyboard-resizable.

With Snap enabled, movement follows the desk's snap interval. Add Alt to bypass snapping temporarily for fine adjustment. Text inputs keep their normal keyboard behavior while editing.

Menu → Desk settings → Grid & snap controls grid appearance, grid spacing and snap divisions. Grid visibility and Snap on/off are separate settings.

## Write

Double-click a card or shape to edit its text in place, or use Properties.

For cards, press **Fit frame to text** below the text input in Properties. It adjusts height to the Markdown content and padding while keeping width and font size. With Snap on, height rounds up to the snap interval. It is unavailable inside Clear Folders or while a cutout is applied.

Follow the editor's instructions to commit. Ctrl+Enter (⌘+Enter on Mac) also commits; Escape cancels this edit. The editor's toggle chooses whether Enter commits or inserts a newline.

Cards support safe Markdown: headings, emphasis, lists, quotes, code, tables, task lists, HTTP(S) links, automatic URL links and image references. Click a task checkbox to toggle its completion state. Raw HTML is not supported. Text inside shapes is plain text.

Hold still on rendered card text for about 0.6 seconds to enter text selection mode. Release, then drag to select text and use Ctrl/⌘+C to copy it. Ctrl/⌘+A selects that card's entire body. Esc or a click/tap outside the card exits. This does not edit the document. Delete, Backspace, cut, paste and desk keyboard shortcuts are disabled in this mode. Holding a link or checkbox does not enter the mode; their click actions are also disabled while selecting text.

In mouse text-selection mode, the wheel scrolls vertically and Ctrl+wheel zooms, reversing their normal roles. Shift while zooming gives finer control. These controls work anywhere on the canvas, including outside the selected card. Middle-button panning also preserves the text selection. When entered by touch, desk panning and zooming are disabled until the mode ends. Text clipped by the card frame remains clipped.

Copying from text selection mode preserves a fully selected link as `[label](URL)`, an image as `![description](source)` and a task checkbox as `[ ]` or `[x]`. Selecting only part of a link label copies that text alone. Tables, emphasis and headings remain rendered text without added Markdown syntax.

AI can call `desk_text_selection_read` for a card's logical position text, then `desk_text_select` to prepare selection. Actions are `mode` (enter), `all`, `range` and `clear` (exit). Every action except `clear` requires the card `id`. These tools do not search, highlight multiple cards or write to the clipboard.

For `range`, use zero-based UTF-16 offsets `[start,end)` in the returned text, not in the Markdown source. Links contribute their displayed labels, images one U+FFFC character, and task boxes `[ ]` or `[x]`. Block separators are LF, table cells TAB and rows LF. Explicit breaks and code whitespace are retained; soft wrapping and list bullets are excluded. Image and checkbox spans are returned in `atoms`.

A range also requires the returned `contentToken`. Changed text/task state, a reloaded document, out-of-bounds offsets or boundaries inside atomic parts/Unicode graphemes are rejected before replacing the current selection. Unrelated card edits do not invalidate the token. Selection is limited to one card, remains transient and adds no document edits or Undo entries. AI cannot change it during human editing/gestures or human-only thinking mode.

Use `![Description](https://example.com/image.png)` for external images or `![Diagram](tabletop://./card-ID)` for an image on the same desk. Local targets can be images, SVGs (including doodles), Mermaid/Wireloom diagrams, QR codes, SVG props or URL cards in QR mode. Only the image content appears, without the title or marks. Source edits are reflected; moving the source does not break the reference. Text cards, missing IDs and references to other desks display an unavailable-image message.

Images retain their aspect ratio within the card width; card frames do not grow automatically. External images load when displayed, and only their URLs are saved in the desk file. Offline or broken images show a fallback. PNG/PDF export temporarily embeds image bytes; images blocked by the host's access policy or other retrieval failures use a fallback with their description. Copying a card does not rewrite reference IDs in its Markdown.

If text overflows, enlarge the card, reduce its font or split the content. Enlarging the inline editor alone does not resize the card itself.

## Search and return to text

The Search sidebar finds text in Markdown cards and Mermaid/Wireloom sources. Run it with Enter or Search; matching is case-insensitive and displays up to 200 results with highlighted excerpts.

Click a result to move to its card. Markdown is selected for copying if the text still matches at the stored positions. Diagram results show source excerpts and focus the card. Search 1–3 are shared with AI, which can also supply a titled list of arbitrary ranges. Each slot independently retains its results and draft query, with up to 200 numbered items. Lists are temporary and reset on reload or document replacement. Clear empties only the displayed slot and restores its normal search field.

## Appearance

Fill, Outline, Text and line-width controls affect selected objects and creation appearance. Merely selecting an object does not change creation defaults. Recommended palettes offer a starting point; Properties provides finer control.

Fill transparency affects background fill only: 0% is opaque and 100% is transparent. It does not fade text, outlines or an image's own pixels.

Menu → Desk settings changes the appearance, grid, snapping and card fonts of the current desk. Changes take effect immediately and support Undo. Confirming **Use desk defaults** restores only the settings on the visible tab.

Menu → Preferences lets you set defaults for new desks. Choose OK to store them in this browser. Existing desks keep their settings. On the General tab, enter a UI font name or leave the field empty to restore the system font. The UI font stays out of desk files.

Menu → Language… changes the interface language locally. Existing content keeps its original language.

Card body font switches all Markdown cards on the desk between sans-serif, serif and monospace. Enter a comma-separated priority list for each family, such as `"Noto Sans JP", Arial`, or leave it empty for the generic font. Code and the Markdown source editor always use the monospace list; the editing preview uses the body font. Text inside shapes and diagrams such as Mermaid is unaffected.

Desk files store card fonts. Until you set card fonts in Preferences, new desks inherit the most recently chosen card fonts in this browser. Loading a file keeps your defaults intact. Available fonts depend on the device. Changing fonts may change wrapping and the required card height.

Tone offers preset dots, stars, triangles, diamonds, hearts and lines. Fill supplies the base color and outline supplies the marks. Fill transparency affects only the base. Choose the solid preset to remove the pattern; the format eyedropper also transfers tones.

## Copy and paste

Use Ctrl/⌘+C, X and V to copy, cut and paste selected items; a Paste button is also available. Inside a text editor, these shortcuts act on text.

Right-click the desk to copy selected items or paste at the pointer. Pasting aligns the upper-left corner of the group with the pointer, subject to grid snapping. In text selection mode, right-click the card body for Copy and Select All. Input fields and links keep the browser’s context menu.

External text becomes a card; a single HTTP(S) URL becomes a link. Images and SVG can also be pasted. If browser clipboard access is unavailable, try Ctrl/⌘+V.

Objects can be copied to another desk connected to the same MCP server. If the source is closed or disconnected, paste may fall back to text or an image.

## Align and match sizes

With multiple objects selected, the Align sidebar offers edge/center alignment, even centers or gaps, and matching widths and heights. While Align is open, click an already-selected object to keep it fixed as the reference. Otherwise the selection bounds are the reference. Distribution needs at least three objects.

Fit frame to text adjusts each text card to its own content. Ownership and connection constraints are respected; unsupported targets are not detached or forced into place.

## Trim images and capture the desk

Select one image card and press Trim, between Image and Cutout. Drag a rectangle, hold Ctrl for a square, and adjust its edge or corner handles. Wheel zooms and middle-button drag pans.

With a selection, Apply trim cuts the working image without closing the editor. Without a selection, Confirm writes the result to the desk. Ctrl+Z/Ctrl+Shift+Z inside the editor use separate local history. The default creates a new card; select Replace original card to replace it. Final confirmation is one desk Undo action. Locked or filed cards cannot be replaced.

The output PNG preserves original pixel dimensions and transparency. Images retaining cutout information are excluded. External-image restrictions and output-limit errors keep the editor open.

Camera copies an arbitrary desk region as an image. With a selection, it smoothly fits the targets before opening the capture frame. Cutout instead uses a shape as a non-destructive content window. These serve different purposes from Trim.

## Group material

- **Clip**: bundle cards and move them together. Adjust the attachment corner, overlap and spacing.
- **Clear file**: hold material while preserving its arrangement and move it as a unit. Release the contents before moving them individually.
- **Ruler**: align cards along an edge. Position freely or equalize gaps or centers.

Try a layout before deciding every measurement.

## Add marks

Stamps, stickers and reactions add marks without changing the main text. Decide what they mean: completion, classification, attention or something else. A stamp is a visual mark, not a built-in task-state transition.

The initial sticker choices are a red circle for column 1 and a green star for column 2. Existing stickers are unchanged.

Pins label places or sequences. Members of a series are numbered and share color, shape and other appearance settings. Double-click a pin to edit its own description. Some settings affect the whole series; descriptions and positions belong to individual pins. Pin frames and numbers retain screen size when zooming, so they can remain useful when zoomed out.

See [Shapes and connections](diagram.md) for lines and navigation with pins and wayfinders.

## Undo and save

Use Undo/Redo, Ctrl/⌘+Z and Ctrl/⌘+Shift+Z. Human and AI edits share the same desk history.

**There is no autosave. Save before closing or reloading.**

- **Save**: choose a destination the first time, then save to it again.
- **Save as**: choose another destination and use it for subsequent saves.
- **Download**: retrieve a desk file through your browser; its settings determine the destination.
- **Load / Upload**: open a saved desk file.

After a successful local save or load via MCP, the status bar shows the full path for the next Save. Download keeps this destination. Upload clears it.

File → Recent desks opens the ten most recent files in the current tab. **Show all…** lists up to 30 entries. Choose an entry to open it, add a desk link or remove it from the history.

To place a link to a different desk, use the arrow beside Link in the toolbar, choose **Add desk link**, then choose a recent file or specify a `.tabletop` file. Static Pages omits local paths, history and the option to create desk links.

Desk files contain content, arrangement, appearance and embedded assets. They do not preserve Undo history or resume the exact current selection and camera position.

Static Pages uses Upload/Download rather than server-side Save/Load. PDF and PNG export the visible composition; keep a `.tabletop` file too if you want to edit it later.

## If an operation is unclear

Select an item from Objects and use Fit selection to find it. If it will not move, check Lock and clip, clear-file or ruler membership. The tutorial demonstrates tools, but your own desk does not have to follow its examples.

### Wireloom UI wireframes

Choose **Wireloom** to add a UI wireframe card. As with Mermaid, double-click to edit its title and DSL source. Ctrl/Command+Enter applies changes and updates the card; Esc cancels. The source can also be edited in Properties. Hold the eye button to preview the draft Mermaid or Wireloom diagram in place. Release it to return to the source without saving the draft. Their source editors use the displayed card height, clamped to 160–480 pixels and reduced further if needed to fit the screen.

Use `text "A longer notice" width=240` to wrap body text at an explicit pixel width. Without it, text stays on one line. This width is independent of the outer card frame: resizing the card scales the diagram, without reflowing it. Japanese width and punctuation handling use approximate metrics.

The source is saved in the desk file. Older builds without Wireloom support cannot open a desk containing these cards; export SVG for use with those builds.
