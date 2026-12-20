# Sliders

A free, open-source presentation editor that runs entirely in your browser. No account, no server, no tracking, works offline. Opens and saves PowerPoint files.

**Use it:** open `index.html` (or `npm run serve` and visit http://localhost:8080). Installable as an app from Chrome/Edge/Safari.

## For Claude and scripts

Describe a deck as JSON and build it headlessly: `node bin/sliders.js build deck.json -o deck.pptx`. Includes auto-fit, a linter (overflow, off-slide, contrast, overlap, alt text), PNG contact sheets for visual checking, and an outline command, free-photo search (`sliders images "query"` or `"src": "search:query"`, auto-credited from Openverse) and citations (`sources`, inline `[@key]`, auto References slides). See [docs/SPEC.md](docs/SPEC.md) and `examples/demo.json`.

## What's in it

**Editing**
- Real rich text: per-character font, size, colour, highlight, bold/italic/underline/strike, links, bullets and numbering with indent levels, line spacing, alignment
- 30 vector shapes with adjustable corners/arrow thickness, solid or gradient fills, borders (solid/dashed/dotted), shadows, opacity, flip, rotate
- Lines and arrows with start/end heads
- Tables (merge-free grid with banding, header row, cell fills, Tab navigation, paste from spreadsheets)
- Charts: column, bar, line, area, pie, donut, scatter, stacked variants, data labels, spreadsheet paste
- Images: drop, paste, URL, crop, circle/rounded masks, brightness/contrast/saturation/blur
- Groups, lock, alignment and distribution, z-order, smart snapping guides, grid, copy style / paste style
- Layouts, 10 themes (recolours your content when switched), backgrounds (solid, gradient, image), slide numbers and footers
- Undo/redo with deep history, autosave, version history, saved presentations library
- Multi-select slides, drag to reorder, hide slides, find and replace, outline-to-slides, command palette (Ctrl/⌘ K), full keyboard shortcuts, accessibility checker

**Collaboration (no server holds your slides)**
- Share > Start a session gives one link (or code). Others open it and they are in: no code swapping
- Full mesh: everyone connects to everyone, so nobody is "the host" and the session survives anyone leaving; people who drop can rejoin and merge
- Live cursors with names, per-object last-writer-wins merging, images included
- Undo/redo is per person: it only reverts your own changes, never a collaborator's
- Finding peers uses public MQTT brokers (HiveMQ, EMQX) as a signalling mailbox. The room key lives in the link's `#fragment`, so the brokers only see AES-GCM ciphertext; documents travel directly browser to browser over WebRTC
- Strict networks: paste your own TURN server under Share > Network options. Manual copy/paste codes still work with no relay at all
- Everything received from a peer is validated before it touches your document

**Presenting**
- Slide transitions (fade, push, wipe, zoom, flip, cube) and object animations (fade, fly, zoom, wipe, spin, bounce, pulse, exit effects)
- Fullscreen playback, laser pointer (L), pen (D), blank/white screen (B/W), jump to slide by number
- Presenter window with notes, next-slide preview, timer (synced with BroadcastChannel)

**Files**
- Export: `.pptx` (text, shapes, tables, images, notes, transitions all native and editable in PowerPoint), PDF, PNG (single or zip), standalone `.html`, Markdown outline
- Import: `.pptx` (text with runs and bullets, shapes, pictures with crop, tables, charts, groups, lines, backgrounds, notes, theme colours)
- Native format `.sliders.json`

## Tests

```
npm i            # puppeteer-core only; uses your installed Chrome (set CHROME=/path to override)
npm test
```

## Known limits

- PPTX export rasterises charts and applies animations only in Sliders (not exported); freeform shapes and SmartArt are not imported
- Collaboration: anyone with the link can edit (treat it like a password); no built-in TURN relay; links only open for others if Sliders is hosted somewhere (otherwise share the room code); no merged table cells
- Fonts are limited to what your system has

MIT licensed.
