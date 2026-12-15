# Canvas

A board that shows the library as a picture instead of a grid. Today it is the tag canvas: every tagged source, grouped by tag, so a designer sees what their tags hold at a glance. Later, a project canvas where the designer places sources, notes and frames for a brand project.

**Depends on:** `sources`, `settings`. **Used by:** the library route. See `apps/web/ARCHITECTURE.md`.

## Behavior

### The tag canvas

- `/library/canvas` is the **Canvas** tab of the library, between **All** and **Deleted**. The tab is selected on that page. The action dock has search and settings there, but no add-source button.
- Each tag group is a hub: a circle with the group name on a chip in the middle. Its tags sit on a ring around it, and a straight line runs from the hub's center to each tag's center. Groups are A–Z, laid out left to right in rows, and nothing overlaps.
- Tags with no group sit around a dimmed **No group** hub, which comes last, like in Settings → Tags.
- Each tag is a smaller circle with its name (without the group) on a chip. Its source cards sit in rings around it: 6 in the first ring, 12 in the next. The full name shows on hover when the chip cuts it.
- A source with several tags shows a copy in each tag circle.
- A tag shows at most 12 cards, the first 12 by id. Past that, a **+N** card links to `/library?tags=<tag>`, the library filtered to that tag.
- Clicking a card opens the source detail dialog, the same one as the library grid. Its previous and next arrows move through the tagged sources. Removing the open source's last tag keeps the dialog open; its cards leave the board behind it.
- A circle's fill is a gradient of its sources' saved palette colors: each source's main color first, then their second colors, up to 4, without repeats. A group hub uses every source in the group. A label with no palette yet shows a neutral gradient from the theme.
- While the canvas is open, sources with no palette get one in the background, one at a time, through the same code the detail panel uses. Labels fill in as they arrive. Leaving the page stops it. A file that can't be read is skipped until the next visit.
- Pan by dragging the board or by scrolling. Zoom with pinch or Cmd/Ctrl + scroll. It opens zoomed to fit everything, at most 100%.
- Nothing moves or saves: no dragging, no selecting, no connecting.
- The board follows the app theme (Light, Dark, System).
- Sources with no tags are not shown. With no tagged sources, the page says "Add tags to sources to see them here."

## Decisions

- **D1** The canvas is part of a project, not its own thing (this replaces the old "Whiteboard" roadmap item). _(2026-10)_
- **D2** The project canvas stores source ids, not copies. Replacing a source's file updates it on every canvas. _(2026-10)_
- **D3** Use React Flow (`@xyflow/react`), no spike. Mado's canvas is mostly cards, every node is our own React component, it is MIT and free, and its lack of a look of its own lets it match the app. The research is under "Canvas library" below. _(you, 2026-12-08)_
- **D4** Build only the top-level tag canvas first, as the second library tab. Users can't create canvases yet. _(you, 2026-12-08)_
- **D5** Tag groups are hubs with lines to their tags; each tag is a circle of its source cards; a source with several tags shows in each. _(you, 2026-12-08)_
- **D6** Auto layout only: pan and zoom, no dragging, nothing saved. The layout is a pure function of the sources' ids and tags (`layoutTagCanvas`), so the same library always looks the same. _(you, 2026-12-08)_
- **D7** Label gradients come from the saved `palette` of their sources. The layout never reads palettes, so a palette that arrives later repaints a label without moving anything. _(you, 2026-12-08)_
- **D8** Tags with no group go under a dimmed "No group" hub, like Settings → Tags. _(AI, 2026-12-08)_
- **D9** Sources with no tags are not shown, and an empty canvas says "Add tags to sources to see them here." The canvas is about tags; the All tab already shows everything. _(AI, 2026-12-08)_
- **D10** At most 12 cards per tag, then "+N" to the filtered library. A third ring would make one tag as wide as a group, and the grid is better for reading many. _(AI, 2026-12-08)_
- **D11** Group hubs get a gradient too, from all of the group's sources, so a group's color reads from afar. _(AI, 2026-12-08)_
- **D12** Missing palettes are worked out on the canvas, one at a time, with `readSourcePalette`, the detail panel's path. Old sources get colors without opening each one, and one file at a time keeps the board smooth. _(AI, 2026-12-08)_
- **D13** Cards are square crops at one size, so the rings stay even whatever the image shape. The detail dialog shows the whole image. _(AI, 2026-12-08)_
- **D14** Scroll pans and pinch or Cmd/Ctrl + scroll zooms, the same as the planned project canvas below. _(AI, 2026-12-08)_
- **D15** Only React Flow's `base.css` loads, and the app tokens style the rest. React Flow 13 has no `colorMode` prop; `forceColorMode` gets the Light or Dark choice, and System is left to the page. _(AI, 2026-12-08)_
- **D16** Hide the React Flow attribution in the corner (`proOptions.hideAttribution`). It is noise on a small board, and the MIT license allows it, though React Flow asks for a Pro subscription in return. _(you, 2026-12-14)_
- **D17** A card shows a small square copy of its image (384 px: the card at full zoom on a dense screen), drawn in the browser once per source and kept in memory for the session, 16 at a time. Decoding the full files took about 3 GB for 450 cards and froze every pan. Nothing is stored. GIFs, SVGs, other moving images, images already small and videos show the original file, so nothing loses motion or sharpness. _(AI, 2026-12-16)_
- **D18** A palette save updates the cached source and does not refetch the library, so filling many palettes does not read every record each time. _(AI, 2026-12-16)_

## Known gaps

- The dialog fades in instead of flying from the card. The fly-in finds a card by `data-source-card`, and a source on the canvas can have several copies.
- There is no zoom control or minimap. Pinch and Cmd/Ctrl + scroll are the only zoom, so a keyboard user can reach only the cards on screen: cards off screen are not rendered (`onlyRenderVisibleElements`).
- A palette read that never settles (a broken video) stops the fill for that visit.
- A video card still loads its original file, once per copy.
- The small copies are drawn again in each session, so on a big library the last pictures take a second or two to show the first time.
- A group with very many tags (about 80 or more, most likely "No group") makes one huge ring, which can't fit on screen at the lowest zoom (5%).
- A tag stored outside the tag rules (an agent's file edit) gives a "+N" link the library filter cleans or drops, so it shows the wrong cards.

## Planned

### The project canvas (roadmap phase 2)

An infinite board inside a brand project. The designer places sources, writes notes, and groups things into frames. Later, AI places directions here, and frames become slides for the client. It will depend on `projects`, `sources` and `storage`, and be used by `projects`.

- Acceptance criteria
  - [ ] Pan by dragging the empty board or with the trackpad. Zoom with pinch or Cmd/Ctrl + scroll. A "zoom to fit" action shows everything.
  - [ ] **Source** item: an image, video or website from the library, shown like its grid card. It can be moved and resized and keeps its aspect ratio. Opening it shows the source detail dialog.
  - [ ] **Text** item: a note with plain text.
  - [ ] **Frame** item: a named area. Items inside it move with it. Frames are the base for directions (phase 5) and slides (phase 6).
  - [ ] **Palette card**: the colors taken from a source (see Colors in `sources.spec.md`).
  - [ ] **Group**: several items that move together, with no visible frame.
  - [ ] Drag a source from a project's source list onto the board. Placing a source on a canvas also adds it to the project.
  - [ ] Select one or more items and press Cmd/Ctrl+C (or "Copy as image"), then paste in Figma. One image pastes the PNG of the original file, the same as copying from the library. Several items or a frame: see the open question below.
  - [ ] Every change is saved on the device right away. There is no save button.
  - [ ] Undo and redo work for every change on the board.
- Seams: a `canvas.actions.ts` that reads and writes a project's canvas items, and the React Flow board component, reused from the tag canvas.
- Out of scope: AI directions (phase 5), present mode, share links, comments and votes on frames (phase 6).
- Open
  - [ ] Does the canvas need free drawing (arrows, shapes) for the free launch, or are cards, text and frames enough?
  - [ ] How to copy several items to Figma (below).

Why copy to Figma matters: it is the bridge from Mado's thinking to Figma's making. A direction built on the canvas should move to Figma without saving and dragging files.

#### Canvas library

Research from 2026-10, settled by D3.

|                                                 | React Flow (`@xyflow/react`)                         | tldraw                                                                                                                                                                  | Excalidraw                                           |
| ----------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| License                                         | MIT, free. Pro (paid) only adds examples and support | Free in development. Production needs a license key: a paid commercial license (price on request), or a free hobby license with a watermark for non-commercial use only | MIT, free                                            |
| Our own React items (source cards, video, site) | Yes. Every node is a React component                 | Yes. Custom shapes are React components                                                                                                                                 | No custom shapes. Images and iframe embeds only      |
| Look                                            | No look of its own. We style it                      | Clean and polished                                                                                                                                                      | Hand-drawn look. Hard to make feel like a brand tool |
| Built in                                        | Pan, zoom, select, resize, groups, minimap           | Everything: drawing, text, frames, arrows, snapping, undo, multiplayer base                                                                                             | Drawing, text, arrows, images, frames                |
| We build                                        | Text editing, frames, snapping, undo, present mode   | Very little                                                                                                                                                             | Fighting its data model and look                     |
| Fit                                             | Good for a canvas of cards. Weak for free drawing    | Best fit, if the license cost works                                                                                                                                     | Poor fit                                             |

tldraw is the better tool, but a commercial license is a fixed yearly cost before Mado earns money. Look at it again when paid plans start (phase 5), or ask tldraw about the price for new companies.

#### Copying several items to Figma

The clipboard holds only one image, so we need a choice. Test each one in Figma before picking.

| Option                            | Figma gets                                           | Good                                          | Bad                                                                                   |
| --------------------------------- | ---------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------- |
| One flat PNG of the selection     | One picture                                          | Works everywhere, simple                      | Images can't be moved apart in Figma                                                  |
| SVG text with each image embedded | A group with one layer per image, in the same layout | Layers stay separate and keep their positions | Big clipboard for many images. Needs a test of how well Figma imports embedded images |
| Figma's own clipboard format      | Real Figma layers                                    | Best result                                   | Private and undocumented. Can break any time. Don't use                               |

Leaning: SVG with embedded images when it pastes well in Figma, with a flat PNG as the fallback for other apps (put both on the clipboard).

### Later

- AI places 2–3 directions as frames with sources, palette, type pair and keywords (phase 5).
- Present mode: frames become slides in the order the designer sets (phase 6).
- Share link, comments and votes on frames (phase 6).
