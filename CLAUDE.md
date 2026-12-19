# Sliders: notes for Claude

To create a presentation, read `docs/SPEC.md`, write a JSON spec, then run
`node bin/sliders.js build spec.json -o deck.pptx` and `node bin/sliders.js render spec.json --sheet sheet.png`
and look at the sheet. Fix all `error` lint items. Example: `examples/demo.json`.

Code map: `js/spec.js` (builder, lint, fit, outline), `bin/sliders.js` (headless CLI), `js/model.js` (document model), `js/render.js` (DOM renderer), `js/pptx.js` / `js/pptx-import.js`, `js/editor.js` (editor), `test/` (`npm test`).
No build step; everything runs from `index.html`.
