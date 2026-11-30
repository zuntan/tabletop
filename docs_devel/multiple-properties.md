# Multiple-selection properties (v0.3.0)

Implementation branch: `feature/v0.3.0`. This feature extends the existing Properties panel; it does not change the desk format or add MCP tools.

The panel displays the intersection of editable fields for every selected object, including the object's current display mode, file/clip/ruler ownership and geometry locks. Numeric fields show `---` when values differ; pickers show `---`, and colors show an unfilled circle with `#------`. These placeholders are never stored. Existing defaults (for example, padding 6 and solid lines) are compared as effective values.

Editing commits just that field to all applicable selected objects in one atomic model batch. Undo restores the whole change once. Invalid input rejects the batch. Drafts preserve their original per-object values, survive unrelated edits, and are discarded on selection change. An external change to the same field prevents a stale draft from overwriting it. IME composition is not committed mid-composition.

Content fields (body/title/pin description, URLs, diagram source and QR payload) remain single-selection only. Pin series appearance is excluded from multiple-selection properties; the existing series controls remain available. Standalone pin appearance controls continue to update series as before.

Coordinates and dimensions are absolute assignments, not relative alignment. If a clip and its papers are selected, coordinate operations target the clip once. Multiple papers belonging to one clip likewise move their existing bundle once, using the first selected paper as the coordinate target. Selected file/ruler owners suppress coordinate updates to their selected members. Existing ownership/layout rules remain authoritative; the panel does not detach members.

Clip/ruler settings can be edited when all selected objects support the field in their current modes. Automatic clip sizing disables manual size; percentage offsets and fixed offsets are distinct fields. Membership editing is not added. Callout style applies per card, preserving each existing tail/binding or using the existing per-card default tail when adding one.

## Implementation

- `property-selection.ts`: shared writable-field policy and coordinate target filtering. The published-object field list provides the starting set; it is not treated as an edit permission list.
- `properties.ts`: existing presentation plus effective-value aggregation and mixed placeholders.
- `property-editor.ts`: selection-scoped drafts, conflict validation and atomic field updates.
- `main.ts`, color and picker adapters: render multiple selection and avoid misleading first-object samples.

The model and archive format remain unchanged. Toolbar actions retain their existing behavior; the strict all-target intersection applies to Properties.

## Verification

Use the normal build before browser tests, because the test server serves `dist/`:

```sh
npm run build
node --import tsx --test tests/property-selection.test.ts tests/fill-opacity.test.ts
node --import tsx --test tests/property-selection.e2e.ts tests/property-editor.e2e.ts tests/object-properties.e2e.ts tests/connector-line-style.e2e.ts tests/format-style.e2e.ts
```

Windows/native desktop validation is outside this browser feature change. The Tauri branch is maintained separately for v0.4.0.

## Review follow-up

Astra 6.2 review identified five integration issues. Property presets now capture a selection epoch, IDs and effective field values when opened, then reject stale choices before generating input/change events. Mouse locks on standalone objects retain explicit Properties editing; clip/ruler model restrictions still apply. Ruler-member coordinates are editable only along a free-layout axis, unless the selected ruler owns the operation. Color display and application both require role support, including wayfinder strokes and clip-only fills.

Regression tests cover preset selection/field changes, unrelated edits while a preset is open, wayfinder/clip color application, ruler axis constraints and owner-priority movement. The pre-existing object-lock test's one-handle expectation was updated to the current eight-handle behavior already covered by resize-handles tests.
