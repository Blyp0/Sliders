# Sliders

A free, open-source slide editor that runs entirely in the browser. No account, no build step, no server, no tracking.

Open `index.html` in a modern browser (or serve the folder with any static server).

## Features

- Slide panel with thumbnails, drag-to-reorder, duplicate, delete, layouts (title, content, section, blank)
- Text boxes, rectangle, rounded rectangle, ellipse, triangle, arrow, line, images (button, paste, or drag-and-drop)
- Move, resize (rotation-aware), rotate, multi-select, nudge with arrow keys, align to slide, z-order
- Fonts, size, color, bold/italic/underline, alignment, fill, border, opacity, themes, speaker notes
- Undo/redo, autosave to local storage
- Presenter mode (fullscreen, arrows/space/click, `B` to blank)
- Save/open `.sliders.json` files
- Export to `.pptx` (opens in PowerPoint, Keynote, Google Slides, LibreOffice) and PDF (browser print dialog)

## Shortcuts

| Key | Action |
| --- | --- |
| `F5` / `Ctrl+Shift+Enter` | Present from current slide / from start |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Undo / redo |
| `Ctrl+C` `X` `V` `D` | Copy, cut, paste, duplicate |
| `Ctrl+B` `I` `U` | Bold, italic, underline |
| `Ctrl+S` / `Ctrl+O` | Save / open file |
| `Enter` or double-click | Edit text |
| `Delete` | Delete selection (or slide, when the slide panel is focused) |

## Tests

```
node test/pptx.test.js      # writes test/out.pptx
```

## Known limits / roadmap

- PPTX export does not include speaker notes; no PPTX import yet
- No tables, charts, groups, animations or slide transitions yet
- Text is plain (one style per box)

MIT licensed.
