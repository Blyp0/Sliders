# Sliders

A free, open-source presentation editor that runs entirely in your browser. No account, no server, no tracking, works offline. Opens and saves PowerPoint files.

**Use it:** open `index.html` (or `npm run serve` and visit http://localhost:8080). Installable as an app from Chrome/Edge/Safari.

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

**Collaboration (no server)**
- Share > Invite someone: copy a link or short code to your collaborator, paste their reply code back, and you are editing the same deck live over a direct WebRTC connection
- Several people at once (the host relays between guests), live cursors with names, per-object last-writer-wins merging, images included
- Everything received from a peer is validated before it touches your document
- Across the internet it asks a public STUN server for your network address (slides never pass through it; switchable off for same-network sessions). Strict corporate NATs may need a TURN relay, which is not included.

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
- Collaboration needs the host to stay online; undo in a shared session can also undo remote changes made since your last edit; no merged table cells
- Fonts are limited to what your system has

MIT licensed.
