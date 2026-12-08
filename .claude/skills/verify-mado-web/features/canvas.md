# Tag canvas

The library's **Canvas** tab shows every tagged source around its tag, and each tag around its group's hub. Spec: `apps/web/src/features/canvas/canvas.spec.md`.

## Sub-features

- `canvas-tab` the tabs read All, Canvas, Deleted; Canvas is selected on `/library/canvas`; the dock has no add-source button there.
- `canvas-layout` one hub per group plus a dimmed `No group` hub, a line from each hub to each of its tags, cards around each tag. A source with 3 tags shows 3 cards.
- `canvas-more` a tag with more than 12 sources shows 12 cards and a link `Show N more tagged <name> in the library`, which opens `/library?tags=<tag>`.
- `canvas-open` a card (button `Open <name>`) opens the detail dialog at `?source=<id>`.
- `canvas-gradient` labels fill with their sources' palette colors; with no palette yet they are neutral and fill in without opening a card.
- `canvas-theme` Settings → Theme → Dark turns the board dark (`.react-flow.dark`).
- `canvas-empty` with no tagged source the page says `Add tags to sources to see them here.`

## Driving it with playwright-cli

Preconditions: the baseline in `README.md`. Add about 15 images (two-color PNGs show real palettes) and tag them through the detail panel as in `tags.md`: e.g. 14 with `style:minimal`, 3 with `style:bold`, 4 with `mood:calm` (one source with all three), 3 with `handmade`.

- `wait-ready.sh` waits for the file input, which the Canvas tab does not have. After a `goto` or `reload` there, wait a few seconds instead, or run `wait-ready.sh` on `/library` first and click the tab.
- React Flow sets `pointer-events: none` on node wrappers. Click the inner buttons and links by role, never the node box.
- Zoom in with `page.mouse.wheel` while holding Control; plain wheel pans.
- `canvas-gradient` needs a tagged source with no `palette`, which no user path makes any more (old libraries have them). Removing the field in IndexedDB is the one allowed setup here; say so in the report.

## Proof

- Screenshots of the whole board (light and dark), one zoomed in on a tag, the open dialog, and the filtered library after `+N`.
- The count of `palette` fields on tagged sources before and after the canvas loads, read with a read-only `indexedDB.open('mado')`.
