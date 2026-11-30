# Alignment and matching sizes (v0.3.0)

Implementation branch: `feature/v0.3.0`. The Align sidebar tab groups edge/center alignment, even spacing, matching sizes, and per-card fit-to-text. No file-format or MCP-tool changes are required.

## Reference and interaction

The default reference is the bounds of the selected objects. While the tab is visible, clicking an already-selected object without dragging makes it the fixed reference and preserves the selection. Shift/Ctrl selection and dragging retain their existing meaning. Selecting another set clears the reference. The reference is transient UI state, not desk data; closing the tab hides its marking without changing geometry or history.

The reference uses the same color/width/dash pattern as normal selection, with a continuous dash-offset animation (one 8 CSS px pattern every 0.6 seconds). Reduced-motion settings use a static alternate dash pattern. The sidebar displays the active reference mode and provides a reset button.

The compact panel places icons beside labels in approximately 30 CSS px high buttons.

## Geometry

- Ordinary cards use their body rectangles, excluding callout tails, stickers and reactions. Head-selection props use their existing selection rectangle.
- Lines use the rectangle spanning their endpoints. Moves preserve their direction and length. Size matching scales endpoint offsets, preserves endpoint direction and the top-left of the rectangle, and may change the angle. A zero-length axis cannot be expanded.
- Pins use the bottom-center tip as a point; pin dimensions remain series settings.
- Selected clips/rulers/files are one unit including their contents. Selected members of a selected owner are suppressed. Owner sizing is unsupported. Membership and attachments are never detached to force a result.
- With no explicit reference, size matching uses the maximum width/height among the supported targets. With a reference, its bounds supply the dimensions and it remains fixed.
- Distribution uses at least three supported units, keeps the outer units fixed and permits overlapping/negative gaps. The chosen single reference does not override these fixed endpoints.

Mixed selections process supported units only. Unsupported units are left to their existing constraints. Unselected clips/files must not be implicitly translated by selecting a single paper. A ruler's free axis can be used, while constrained axes are unsupported. Standalone mouse locks continue to permit explicit edits; model-enforced clip/ruler restrictions remain in force. Bound/joined lines and attached pins/wayfinders are not explicitly moved or resized. Existing dependent connections can still follow their targets normally.

The pure planner resolves the candidate batch with the current geometry model and excludes any candidate whose requested geometry cannot be achieved. It also protects a fixed reference from indirect movement. It compares attachment, binding, junction and ownership relationships across the whole scene, including unselected objects. If a batch moves the reference or changes any relationship, it tries omitting one candidate at a time from the whole batch and removes a candidate that reduces these violations. This keeps targets that must move together in the same trial. Independent improving omissions are combined and validated to avoid one round per rejected target. When no single omission improves the result, it falls back to safe dependency groups and validates their combined result again. Groups follow ownership, attachments, bindings and junctions; opposite line endpoints stay separate unless a selected target moves both. If no safe reduced batch is found, it fails without changes. Reference lines preserve each endpoint, not just their bounding box. Distribution is recalculated for the remaining targets after an exclusion, including the minimum of three targets. Valid changes are committed atomically with exact coordinates, no new snapping, and one Undo entry. Already-aligned objects create no history entry. Full and partial failures use concise operation-specific messages.

Fit-to-text uses the existing live Markdown measurement at the current width, individual per-card height, and the existing grid height rounding. It batches supported text cards into one Undo action. This operation intentionally ignores the alignment reference.

## Implementation and verification

- `alignment.ts`: units, bounds, capability filtering, pure arithmetic, normalization checks and operation planning.
- `alignment-panel.ts` / `alignment.css`: panel, commands, reference state and moving dashes.
- `main.ts`: reference click vs gesture discrimination, selection overlay and model commits.
- `sidebar.ts`: Align tab, preserving existing tab behavior.
- Existing Tabler outline icons are vendored unmodified with their existing MIT license; provenance is recorded in `src/vendor/tabler/README.md`.

Build before browser tests because their server serves `dist/`:

```sh
npm run build
node --import tsx --test tests/alignment.test.ts tests/property-selection.test.ts
node --import tsx --test tests/alignment.e2e.ts tests/sidebar.e2e.ts tests/property-editor.e2e.ts tests/property-selection.e2e.ts tests/resize-handles.e2e.ts
```

Native desktop/Windows verification is separate from this browser implementation. Commit only on the user's instruction.
