# Line angle constraints (v0.3.0)

Connected-line input and existing endpoint dragging share `line-angle.ts`.

- No Ctrl: existing free-angle snapping.
- Ctrl: horizontal or vertical, whichever is nearer to the pointer direction.
- Ctrl+Shift: nearest 15-degree ray, including 30 and 45 degrees.
- Alt: bypass connections and grid while retaining any active angle constraint.

The opposite endpoint (or previous vertex during input) stays fixed. Pointer coordinates are projected onto the selected ray, so length remains draggable. Constraints use world coordinates and do not depend on zoom. Pressing or releasing Ctrl, Shift or Alt updates the preview without requiring another pointer move.

Angle constraints take priority over connections and grid rounding. Only anchors and endpoints on the selected ray can become connection candidates. Candidate filtering happens before nearest-target selection, so a closer incompatible target does not hide a compatible one. The fixed tolerance for ray membership is 0.000001 world units. Ordinary snapping keeps its existing distance threshold in screen pixels.

Endpoint highlights, gesture previews and committed coordinates use the same resolver. Loop closure also uses the angle-compatible rule and previews the actual origin that will be committed. Existing junction, ownership and lock behavior is retained; Alt can detach a dragged endpoint under the existing junction rules. Each endpoint gesture or added segment remains one Undo action.

`connector-view.ts` shares visible pin anchors between rendering, endpoint gestures and connection candidates. Pin glyphs keep their screen size, so their displayed anchors can differ from persisted coordinates at other zoom levels. A scene index shares each junction leader's visible endpoint among all joined endpoints, without propagating through a line to its opposite end. Angle projection and pointer deltas use those displayed anchors; unchanged bound endpoints retain their model coordinates. Connected-line input also refreshes the current vertex and loop origin from the visible scene. Modifier previews update after sub-two-pixel drags, while a click without movement remains a no-op.

Connected-line input caches the surviving created IDs by revision, document generation and created-array identity. Closure previews reuse this cache instead of cloning the scene once per created segment. A browser regression fixture with 210 existing lines and 40 newly created segments checks that a pointer event performs no more than two scene clones.

Freehand input, moving entire lines, batch angle editing and dedicated panels are outside this change. Ctrl-based selection outside endpoint handles and line-input mode is unchanged. There are no document-format or MCP-tool changes.

Implementation:

- `line-angle.ts`: key mapping, projection, compatible-target predicate.
- `geometry.ts` / `connector-junctions.ts`: optional candidate predicate, preserving other callers.
- `continuous-lines.ts` / `line-input.ts`: angle-constrained vertices and live key updates.
- `diagram-gestures.ts` / `main.ts`: endpoint dragging, highlights and live key updates.
- `connector-view.ts`: common visible endpoints for pin-connected lines.

Build before browser tests, which serve `dist/`:

```sh
npm run build
node --import tsx --test tests/line-angle.test.ts tests/continuous-lines.test.ts tests/connector-junctions.test.ts
node --import tsx --test tests/line-angle.e2e.ts tests/continuous-lines.e2e.ts tests/connector-junctions.e2e.ts tests/shared-grid.e2e.ts
```
