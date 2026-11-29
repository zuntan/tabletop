# Fill tones (v0.3.0)

The toolbar and Properties fill controls share a preset palette. It has no per-preset size/spacing settings, visible names or footer. Names remain as tooltips and accessible labels. Selecting a preset leaves the palette open; clicking outside or Escape closes it. Mixed eligible selections display a mixed preview; Properties requires every selected object to support tone, while the toolbar applies to eligible objects and updates creation defaults.

Order (three columns): `none`, `dots-fine`, `dots-coarse`, `stars`, `triangles`, `diamonds`, `hearts`, `slash`, `bold`, `cross`, `horizontal`, `vertical`. Dots and symbols use alternate half-offset rows. Preset geometry is defined in `tones.ts` and shared by previews and rendering.

`tone` is an optional object/default string. Missing means solid; explicitly selecting solid writes `none`. Supported families are shapes, text, clear files and ordinary URL links. QR mode hides but retains the URL card's tone; desk references and other families reject it. Pin series omit this setting. Public add/update/defaults input accepts only known presets. Stored future IDs survive loading and geometry edits and render as solid; the UI marks them unknown. No save format version changes are required.

`fill` remains the base and `stroke` supplies the marks. Both paints live in one self-contained SVG pattern, with `fillOpacity` applied to its base rectangle only. The marks retain the outline color opacity; even a fully transparent base leaves the pattern visible. Transparent base leaves marks; transparent stroke leaves the base. `strokeWidth` changes the outline only, not preset geometry. Patterns scale with camera zoom; resizing keeps their world-unit dimensions and changes repeat count. The pattern origin is the card's top-left. Cutout source transforms are compensated so marks do not stretch with the frozen source. Pattern definitions remain inside each card for standalone PNG and scene/PDF cloning.

Format capture explicitly records `none` for solid sources; legacy saved slots with no tone still leave the destination tone unchanged. Clear-file format capture/application now transfers fill, fill opacity, stroke, stroke width and tone. QR/desk-link cards do not transfer tone. Creation defaults and local format memory support it without leaking it into other object types.

Verification: `tests/tones.test.ts` covers target policy, archive/copy/Undo, atomic rejection, defaults, format memory and preset order. `tests/tones.e2e.ts` covers both controls, mixed/unsupported selections, persistent palette, file format transfer, opacity pixel checks, resizing, transparent colors, URL/QR switching, cutout compensation and PNG/PDF export. Existing format, property, file and cutout tests provide regression coverage.

A running MCP daemon needs restarting after this schema change before it accepts and saves tone-bearing desks. Save the existing desk before updating its browser bundle.

## Code review follow-up

Pin series creation filters tone out of desk defaults. New-object formatting uses the desk's current tone, explicitly discarding stale local values after Undo or LOAD, and checks desk-reference context before applying link styles. Unknown defaults remain stored but are not passed as explicit new-object presets. Legacy solid and unknown-ID cards are copied as explicit solid (`none`), preserving their displayed appearance even when the destination defaults use a pattern; unknown IDs remain on the originals. Palette refresh reads only selected objects and does not clone the whole scene.
