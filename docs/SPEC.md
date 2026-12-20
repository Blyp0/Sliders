# Sliders spec: build decks from JSON

Write a JSON spec, run one command, get a checked `.pptx` / `.pdf` / `.html`. The CLI uses the same code as the editor (headless Chrome), so what you render is what the app shows.

## Workflow (recommended)

```
node bin/sliders.js build deck.json -o deck.pptx          # builds, auto-shrinks overflowing text, lints
node bin/sliders.js render deck.json --sheet sheet.png    # contact sheet PNG: LOOK at it before delivering
node bin/sliders.js check deck.json --json                # exit 1 if any error-level issue
node bin/sliders.js outline deck.pptx                     # text outline with x,y,w,h of every element (also for imported .pptx)
node bin/sliders.js images "brandenburg gate" -n 4        # find free photos (downloads to ./assets, prints author + licence)
node bin/sliders.js schema                                # allowed layouts, themes, shapes, charts, animations
```

Fix every `error`; read every `warn`. Build prints warnings for unknown names (it never silently guesses). Requirements: Node 18+, Chrome/Chromium (`CHROME=/path` to override), `npm i`.
Inputs: spec `.json`, a saved `.sliders.json`, or an existing `.pptx` (imported, then linted or re-exported).
Outputs (`-o`, repeatable): `.pptx` `.pdf` `.html` (standalone player) `.sliders.json` (editable in the app).
In the browser console: `await S.spec.open(spec)` loads a spec into the open editor; Tools > Build from JSON spec does the same.

## Spec shape

```json
{
  "title": "Deck title",
  "theme": "Midnight",
  "footer": { "num": true, "text": "Company" },
  "slides": [ { ...slide } ]
}
```

Themes: Light, Dark, Midnight, Sunrise, Forest, Paper, Mono, Ocean, Neon, Slate (`schema` is authoritative).
Canvas is **960 x 540** px. Origin top-left. Keep content inside x 40..920, y 30..510.

### Slide

| key | meaning |
|---|---|
| `layout` | `title`, `content`, `two`, `titleonly`, `section`, `quote`, `caption`, `blank`. Default: `content` if body/left given, `titleonly` if only a title, else `blank` |
| `title`, `subtitle` | placeholder text (`quote` layout: title = the quote, subtitle = attribution) |
| `body` | string or array of lines for `content` |
| `left`, `right` | the two columns of `two` |
| `elements` | extra objects, see below |
| `columns` | weights for flowed elements, e.g. `[2,1]` |
| `background` | colour, or `{"gradient":["#112233","#334455"],"angle":135}` |
| `notes` | speaker notes |
| `transition` | `none fade push wipe zoom flip cube`, or `{"k":"fade","duration":600}` |
| `hidden` | skip when presenting |

Unused placeholders are removed automatically; there are never empty "Click to add" boxes in output.

### Text markup (everywhere text is accepted)
Lines starting `- ` are bullets (indent 2 spaces per level), `1. ` numbered. Inline `**bold**`, `*italic*`, `[label](https://url)`. `\n` separates paragraphs; arrays are one line per item.

### Elements
All accept `name`, `alt`, `opacity` (0..1), `rotate` (deg), `shadow` (`true`), `animate` (`"fade"|"fly"|"zoom"|"wipe"|"spin"|"bounce"|"pulse"` or `{"k","trigger":"click|with|after","duration","delay","dir","exit"}`).

**Positioning:** give `x,y,w,h`, **or omit all four** and the element flows into equal columns below the title (weights via slide `columns`). Lines need `x,y` and `x2,y2` (or `w`).

- `text`: `text`, `size` (default 24), `color`, `bold`, `italic`, `font` (`head`|`body`|name), `align` (left|center|right|justify), `valign` (top|middle|bottom), `fill`, `role:"heading"`, `lineHeight`.
- `shape`: `shape` (see schema, e.g. `rect round ellipse chevron star5 heart cloud bolt hexagon speech arrowR`), `fill`, `stroke`, `strokeWidth`, `radius` (0..1), plus optional `text` (centred, contrast colour picked for you).
- `line`: `x,y,x2,y2`, `color`, `width`, `dash` (solid|dash|dot), `arrow` (true|"both").
- `image`: `src` (file path, http(s) URL, data URL, or `"search:<query>"`; CLI embeds it. See Images), `orientation` (`wide|tall|square`, search only), `cite`, `alt` (**always give one**), `fit` (`contain` default | `cover` crops to the box), `mask:"circle"`, `rounded` px.
- `chart`: `kind` (column bar line area pie donut scatter), `title`, `categories`, `series:[{name,values,color}]`, `labels`, `stacked`, `legend`.
- `table`: `rows` (first row is the header), `colWidths`, `size`, `align:["left","right",...]`, `accent`. Numbers right-align automatically.

Colours: `#rrggbb`, `accent1`..`accent6`, `bg`, `text`, `muted`, `white`, `black`, `transparent`. Prefer theme colours so retheming works.

## Images
- `"src": "search:brandenburg gate at night"`: the CLI searches Openverse (free, openly licensed photos incl. Wikimedia Commons; no key), embeds the best unused match, fills `alt` if missing, and adds a credit (see Citations) to that slide automatically. Needs internet. Make queries concrete (subject + setting); add `"orientation":"wide"` for banners.
- To choose by eye: `node bin/sliders.js images "<query>" -n 6 --dir assets`, look at the files, then use the chosen path as `src` and copy its `source` JSON into `sources` (then add `"cite":["<key>"]` to the image).
- Licences are CC0, public domain, CC BY, CC BY-SA and similar: credit is required for most, which is why the footnote is automatic. Never use images from random web pages.

## Citations
```json
{ "sources": { "imf": { "author": "International Monetary Fund", "title": "World Economic Outlook", "year": 2024, "publisher": "IMF", "url": "https://www.imf.org/en/Publications/WEO", "accessed": "2026-12-20" } },
  "slides": [
    { "title": "GDP", "cite": ["imf"], "body": ["- Germany is the largest EU economy [@imf]"] },
    { "references": true } ] }
```
- `sources`: key -> `{author, title, year, publisher, url, accessed, license}` (all optional except `title`).
- Cite with an inline `[@key]` in any text (becomes `[1]`, numbered by first use across the deck), `"cite":[keys]` on a slide, or `"cite"` on an element. Each slide with citations gets a small "Sources" footnote (the layout area shrinks to make room).
- `{ "references": true }` as a slide (or `{"references":{"title":"Sources","perSlide":5}}`) is replaced by References slide(s) listing everything cited, in order. Put it before the closing slide. `"references": true` at top level appends it at the end.
- Build warns on unknown keys and on sources that are never cited. Do not invent sources or statistics: cite only what you actually read, and say "approx." for rounded figures.

## Lint codes
`off-slide`, `overflow` (errors); `no-title`, `dense` (>90 words), `empty`, `contrast` (<4.5:1), `small-text` (<14px), `overlap`, `alt-missing`, `chart-untitled` (warnings). Auto-fit shrinks overflowing text (min 12px, titles 24px) before linting, so a remaining `overflow` means the content truly does not fit: cut words or split the slide.

## Design rules that produce good decks
- One idea per slide; title states the takeaway ("Revenue grew 24%", not "Revenue").
- <= 6 bullets, <= 12 words each. Body 24px, never below 18. Titles 36-44px.
- Prefer a chart/table/image over paragraphs. Give every chart a title and every image alt text.
- Keep 40px margins, align to a few shared x positions, use 2 columns max per slide.
- Use 1-2 accent colours consistently; keep contrast high. Put detail in `notes`, not on the slide.
- Open with a `title` slide, close with a call to action or summary. Use `section` slides to break up long decks.
- Always render the contact sheet and inspect it; lint cannot judge taste.
