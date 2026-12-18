# Sources

## Purpose

A source is one saved piece of inspiration: an image, a video, a website, a text (`.txt`, `.md`), or a font family (`.ttf`, `.otf`, `.woff`, `.woff2`).
Everything stays in the browser: the record in IndexedDB, the file in OPFS.

**Depends on:** `storage`, `collections`, `desktop`, `shortcuts`. **Used by:** `collections`, `search`, `export`, `import`, `review`. See `apps/web/ARCHITECTURE.md`.

## Behavior

### Adding

- Drop files on the library or on a collection card to add them there. Many files at once is fine; each one saves on its own, so one bad file does not lose the others.
- While files are dragged over the library or a collection's grid, the grid shrinks a little behind a frosted veil that spans the full page width (the grid bleeds to the page edge), and a card in the middle of the visible part says "Add 3 files to Library" (or "Drop to add to …" for one file) with the size limit. With reduced motion on, nothing scales; the veil and card only fade.
- Pasting a file or a URL adds it, unless the focus is in a text field.
- Only images, videos, text files (`.txt`, `.md`, `.markdown`) and fonts (`.ttf`, `.otf`, `.woff`, `.woff2`), up to `MAX_FILE_MB`. Text files are limited to `MAX_TEXT_MB` (1 MB), font files to `MAX_FONT_MB` (30 MB).
- SVG is an image. The card takes its shape from the size the browser reports, which comes from `width`/`height`, or from `viewBox` when they are missing. An SVG with none of them gets the browser default of 300×150.
- The kind comes from the MIME type, then the extension: many systems give `.md` no type. Other `text/*` files (HTML, CSV, code) are rejected.
- A pasted URL becomes a website source with a preview. An X/Twitter post that has a video becomes a video source instead. If that download fails, it stays a website.
- While the preview loads, a card with the site's domain and the same spinner overlay as "Optimizing" sits first in the grid, at the OG image ratio (1200×630), because most website thumbnails are OG images and the real card lands in the same box. The pending card gets the id the source will be saved with, so the real card takes its grid slot and the grid does not move twice. It shows only where the site is going: the Library, or that collection. The URL dialog closes at once, since the card shows the wait.
- If the preview fails, the toast says why: the server cannot be reached, the link is not valid, the link points to a private or local address, or the website could not be loaded.
- A whole folder can be imported from Settings → Data (see `import.spec.md`).
- The plus button in the dock opens a panel as wide as the dock, with **Add file**, **Add website**, **Add markdown** and **Add font**. **Add font**'s picker shows only font files and takes many at once. **Add file** takes fonts too. Its top line says where new sources go ("Add to Library" or the collection name). It springs open like the search panel; with reduced motion it only fades. Escape or a click outside closes it.
- The plus menu has **Add markdown**: a dialog with an optional title and a text box. It saves a text source in the current collection. **Add markdown** is disabled while the text is empty, and over 1 MB it shows the limit. Cmd/Ctrl+Enter saves. If saving fails, the dialog keeps the text.

### Selecting and deleting

- The circle on a card selects it. Shift-clicking another circle selects the range between them. **Cmd/Ctrl+A** selects every source in the grid, and **Esc** clears the selection.
- **Delete** or **Backspace** deletes the selection, the same as the Delete button: to the trash with an Undo toast, or, in the trash, for good after a question. See `shortcuts.spec.md`.

### Copying an image

- **Cmd/Ctrl+C** with one selected card, or **Copy image** in the detail dialog's toolbar, puts the picture on the clipboard as a PNG, ready to paste in Figma, Slack, Keynote or Docs. A toast says "Copied".
- The PNG is drawn from the stored file at its full size, not from the small picture in the grid. JPEG and WebP become PNG, and transparency is kept.
- A video copies the frame on screen at the moment of the press. With no frame on screen (the card is far away or still loading), it copies the frame at 0.5 s.
- A website copies its preview image, and a text copies its thumbnail. An animated GIF copies its first frame.
- A source with no stored picture (a font, a text or website with no thumbnail) has no **Copy image** button, and Cmd/Ctrl+C does nothing for it.
- Cmd/Ctrl+C stays with the browser when several cards are selected, when page text is highlighted, in a text field, and while a dialog or a menu is open.
- If the browser blocks the clipboard, the toast says so. If the file can't be read, the toast says that instead.

### Text sources

- The text lives in the record (`text: { body, format, fileName }`), not in OPFS. Like a website, its `storageKey` and media fields describe its optional **thumbnail**, an image or a video.
- **Card:** only the first sentence, in a serif font, at most 4 lines. The first Markdown heading wins; otherwise the first sentence of the first line with words, with Markdown signs removed. No fixed shape: the card grows with its text. A thumbnail sits under the text, inset by 6 px with corners parallel to the card's.
- **Detail dialog:** a paper sheet that scrolls. Markdown is drawn with GFM (tables, task lists); plain text keeps its line breaks. Raw HTML shows as text and never runs. Links open in a new tab with `rel="noreferrer"`. Remote images are never loaded; they show as a link with their alt text.
- **Editing:** the Edit button or <kbd>E</kbd> turns the sheet into a text box with the raw text. Save with the button or <kbd>⌘/Ctrl+S</kbd>. Empty text or text over 1 MB can't be saved. With unsaved changes, Cancel, closing and moving to another source ask "Discard your changes?". Saving changes only the body, never the name, note, link or collections.
- **Download** gives the text file, not the thumbnail.

### Font sources

- **One source per family.** Font files added together (one drop, one pick, one paste, or one folder in an import) are grouped by the family in their file name, ignoring case. Each group becomes one source with one file per style.
- **The name is all we read.** `Inter-SemiBoldItalic.woff2` → family "Inter", weight 600, italic. Weight words: Thin/Hairline 100, ExtraLight/UltraLight 200, Light 300, Regular/Book/Normal 400, Medium 500, SemiBold/DemiBold 600, Bold 700, ExtraBold/UltraBold/Heavy 800, Black 900, at the end of the name, with or without `-`, `_` or a space. A word only counts when it starts a word, so "Kobold" stays "Kobold". `[wght]`, `Variable` or `VF` makes a variable font covering 100–900. No weight word means 400.
- **Checks:** each file must load with the browser's `FontFace`. A file that doesn't, a file over 30 MB, or a second file for the same weight and style is skipped with a toast; the others still save. If no file in a group saves, no source is made. `.ttc` collections are not accepted.
- The record keeps `font: { family, sample, coverFace, faces }`. Each face is `{ storageKey, fileName, mimeType, sizeBytes, weight, style }` with its own file in OPFS. The top-level `storageKey` is `null`, so compression, colors and replace skip fonts on their own. `sizeBytes` is the sum of the faces.
- Each source's faces are loaded into `document.fonts` under one family name, `mado-font-<sourceId>`, with weight and style descriptors, so the browser picks the file from `font-weight` and `font-style`.
- **Card:** white with a hairline border (the page color in dark mode), a fixed 4:3 shape, the cover sentence centered in the cover style, at most 3 lines, and a footer in the app font: the name, "N styles" and one bar per weight, thin to thick. No hover caption: the footer already shows the name. Only the cover style's file loads, and only near the screen. Until it loads, the sentence is in the app font, so the card never changes shape. If it can't load, the footer says "Can't show this font".
- **Cover:** `sample` is the sentence (empty means "The quick brown fox jumps over the lazy dog", up to 200 characters). `coverFace` is the style that draws it; `null`, or a style that was removed, means the style closest to Regular, upright first.
- **Detail dialog ("Poster"):** the card itself grows into the viewer, the biggest 4:3 that fits, and the FLIP flies it from its card (anchor center). Under it a switch shows **Cover**, **Waterfall** (12–72 px) or **Glyphs** (A–Z, a–z, 0–9 and signs), all in the cover style. The switch starts on Cover each time.
- **Sidebar, under Details:** **Cover sentence**, a text box. The poster follows each key; it saves on blur. Escape undoes the edit; with nothing to undo, Escape closes the dialog. Then **Cover style**: one row per style, drawn in its own style. Picking a row saves it as the cover at once. Each row's `⋯` menu downloads that style or removes it, after a question, since its file is deleted for good. The last style can't be removed. **+ Add styles** opens the font picker.
- **Adding styles:** the toolbar's **Add styles** button, the **+ Add styles** row, or a drop on the viewer. The new files join this family whatever their family name says. A style the font already has is skipped.
- **Download:** one style gives its file; more give `<family>.zip`.
- A font can't be replaced, and a font file can't replace another source's file.

### Detail panel order

- Name, URL, **Color palette**, Collections, Tags, then Note. Color palette, Collections and Tags are sections with a plain text label, like Name and URL, spaced the same as every other block. The note comes last because it is read less often than the tags and collections.

### Colors

- In the **Color palette** section after the URL, up to 5 swatches show the main colors of the source's media (an image, a video's frame at 0.5 s, or a website's or text's thumbnail). Most used first. Clicking one copies its hex, like `#1f2a44`, with a "Copied" toast.
- Worked out on the device the first time the panel shows a source with no `palette`, or in the background on the tag canvas (see `canvas.spec.md`), then saved on the record. One code path covers new and old sources. Replacing the file clears `palette`, so the next view works it out again.
- How: draw the media at 64×64, skip see-through pixels, count colors in buckets of 16 levels per channel, fold each bucket into a bigger one that looks the same, drop colors under 2% of the image, keep 5 (`source-palette.ts`). Counting, not splitting, so an exact color keeps all its pixels and no in-between color is made up.
- The save checks that the file is still the same one, so a slow read can't put the old file's colors on a replaced file.
- If it fails (a broken file, no `OffscreenCanvas`), there is no row and the next view tries again.

### Tags

- In the panel, a source's tags are chips in one row with a **+ Add** field after them, styled like the Collections **+ Add** pill. It widens while focused. Typing opens a list of the user's own tags that contain the text (names that start with it first, then the rest, 6 at most, with how many sources use each), plus **Create "…"** for a new one. Nothing shows before typing. Enter or a click adds the tag. Backspace in the empty field removes the last chip. Escape closes the list, and with the list closed it closes the dialog; it never removes tags. Half-typed text with no matches (like `style:`) closes the list but stays in the field while it has focus; leaving the field clears it. Built with the shadcn Combobox (Base UI) in `packages/ui/src/combobox.tsx`, trimmed to its chips parts, with no select-style box.
- A tag is lowercase, 1–40 characters, made of letters (any language), digits, spaces and `-`. Extra spaces are squeezed. A wrong tag shows "Use short words, like "handmade" or "style:minimal"." on Enter and is not saved.
- **Groups are the user's own.** A tag in a group is stored as `group:name`, like `style:minimal`. A tag with no group is just `minimal`. There is no fixed list of groups or starter tags.
- **Settings → Tags** lists every tag in a box per group (A–Z), then **No group**, with counts. Change a tag's group by dragging it onto another box, or with the group menu on its row (the keyboard way). Dropping on **+ New group** or picking **New group…** asks for a name. **Rename** on a group renames it. Each change is planned and saved inside one lock from every stored tag (trash and suggestions included), so nothing is left in the old group, and it merges a tag that already exists there. **No group** is always shown, so a tag can be dragged out of the last group. A `?tags=` filter that holds a renamed tag follows the new name.
- Dragging is for the pointer only. Escape during a drag cancels it and keeps Settings open.
- On screen a grouped tag reads `style-minimal`, with the group dimmed. The switch **Show group names on tags** (on by default, saved per browser) hides the group part. It changes only how tags read.
- **Suggested tags** (`suggestedTags`) are ideas from AI. They show as dashed chips with Accept and Reject, plus **Accept all**. Accepting moves a tag into `tags`. A tag in `tags` is never also in `suggestedTags`. Adding a suggested tag by hand accepts it.
- **Filter.** The library and every collection page show a **Filter** button above the grid when their sources have tags. Its menu lists the tags on that page's sources, under one heading per group and **No group**, with a count. Picked tags show as chips next to it, with **Clear** when there are two or more.
- A source must have **every** picked tag to show. The picks live in the URL (`?tags=style:minimal,handmade`), so back, reload and a shared link keep them. A bad tag in the URL is dropped.
- The source open in the detail dialog stays in the grid while the dialog is open, even if a tag change means it no longer matches. Otherwise removing a filtered tag would close the dialog mid-edit.
- The menu counts the tags of the sources now shown, so each count says what a pick would leave.
- A tag an agent wrote outside the rules (like `Calm`) still shows and can be removed or rejected, because removal matches the stored text exactly.
- When the picks match nothing on the page, the grid shows "No sources with these tags." and **Clear filter**.
- The trash has no filter.

### Compression

- After a file is added or replaced, it is shrunk in the background, one file at a time.
- Animated and vector images are never compressed.
- The smaller file is saved under a new `storageKey`, and the original is deleted once the record points at the new one. The record and its file always match.
- While a video is compressing, the card and the viewer show a spinner instead of the video. The original may be a format the browser can't play, and its file is deleted when the compressed one takes over.
- If the source was deleted or its file was replaced while compressing, the compressed file is deleted and the record is left alone.

### Detail dialog

- Arrow keys move to the previous/next source, except while typing in a field.
- A click on any empty space closes the dialog: the backdrop, the empty middle of the toolbar row, and the space beside an image. The image box takes the picture's own shape (a size container query), so the empty sides are not part of the image, and small images still grow to fill the viewer.
- On desktop, websites use an isolated native `WebContentsView` regardless of iframe policy, with the stored thumbnail and Open website link as loading/failure fallback. The native view is hidden during dialog motion and covered dialogs, and closed during file drags or when leaving the source.
- In a browser, website sources that can be embedded show the live page in an iframe. Their stored image is a **thumbnail**, shown only in the details panel.
- In a browser, websites that cannot be embedded show their image. With no image, the viewer offers "Add a file".
- Opening a source grows it out of its grid card (FLIP), and closing shrinks it back into the card of the source shown last. An image or video flies on its own; a text sheet flies from its top, so its first line lands where the card's was; an embedded website flies its whole frame, showing its thumbnail until the page loads. Only the first source after opening flies; arrow keys swap without it. With no card on screen or reduced motion on, the dialog just fades.

### Replacing the file

- Use the toolbar button, the viewer's "Add a file" button, a drop on the viewer, or the panel thumbnail.
- The name, note, link and collections never change.
- A site that can be embedded stays a website, and only its thumbnail changes. Images and videos are allowed.
- A text stays a text. An image or video becomes its thumbnail; a `.txt` or `.md` replaces its text and keeps the thumbnail. A text file on any other kind is rejected.
- A site that cannot be embedded turns into an image or video source and loses its `site` preview, but keeps its link.
- Only one replace per source at a time. A second drop shows "Wait for the current replace to finish."
- Dropping a file on the panel, the toolbar or the backdrop does nothing. It never replaces the file and never adds a new source.

### Grid

- A card more than one screen above or below the visible area is **far**. Its image or video is removed, and only a box with the same size and a soft background stays.
- A card within one screen loads its media and fades it in once it has loaded.
- A video plays while at least half of it is on screen, and pauses otherwise. With reduced motion on, it never plays by itself.
- A video that went far and comes back starts again from the beginning.
- **Settings → General → Source names** puts a card's name **On hover** (the default: over the bottom of the picture, with the collection name in the library) or **Below** the picture, always visible, as `name — site`. Only websites have a site. Files show just their name, and the collection name is not shown.
- In "Below" the name gives way first, so the site stays readable. The picture box is still the card for opening, selecting, deleting and the detail dialog's fly-in. The caption under it does nothing when clicked.
- Switching lays the grid out again, so taller cards never overlap.
- The choice is saved in this browser, not per account, as `mado:source-caption` in `localStorage`, like the theme. A missing or bad value, or blocked storage, means On hover. Other open tabs follow a change.

### Deleting

- Deleting moves a source to the trash, with an undo toast. The file stays in OPFS.
- Restoring only clears `deletedAt`.
- Hard delete is only for sources already in the trash. It removes the record and the file, so the UI must confirm first.
- Deleting a collection trashes the sources that were only in it. Sources that are also in another collection just lose that collection.

## Decisions

- **D1** The clipboard gets the `ClipboardItem` right inside the click or key press, with a promise of the PNG. Safari refuses a clipboard write that comes after an `await`.
- **D2** One rule says what can be copied: exactly one source, with a stored file. So a text with a thumbnail copies the thumbnail, and fonts never copy. _(AI, 2026-12-15)_
- **D3** Several selected cards copy nothing. The clipboard holds one image, and picking one of them would be a guess. How to copy several to Figma is an open question in `canvas.spec.md`. _(AI, 2026-12-15)_
- **D4** A video with no frame on screen copies the frame at 0.5 s, the same one its colors come from (`source-video-frame.ts`). The very first frame is often black. _(AI, 2026-12-15)_
- **2026-10 — Replace writes the new file under a new `storageKey`.** If the save fails, the old file is still there. Also, `useMediaObjectUrl` reloads even when the new file is the same size.
- **2026-10 — The replace kind is decided inside the save transaction**, not from an earlier read. Another replace or compression could change the record in between.
- **2026-10 — Compression does not block replace.** A stale result is dropped (see the 2026-12 decision below).
- **2026-12 — Compression writes the smaller file under a new `storageKey`, like replace.** Inside the lock it swaps in the new key, size, name, type and metadata only if the record still uses the original key, then deletes whichever file lost. Before, it wrote over the same key and checked after: a reader (export, sync, a card) could get new bytes with the old type and size, and a failed save left the bytes and the record apart for good.
- **2026-10 — The replace drop zone does not use react-dropzone's `disabled`.** `disabled` removes the drag handlers, so the drop would bubble up to the library zone and be added as a new source. Busy state is checked in `onDrop` instead.
- **2026-10 — The drop highlight also needs recent drag events (`useIsDragOver`).** react-dropzone reads the dragged files after `dragenter`. If that finishes after the drop, it sets the active state again and the "Drop to add" overlay never goes away. The highlight now shows only while `dragenter`/`dragover` fired in the last 500 ms, and a drop clears it at once.
- **2026-10 — The iframe drop overlay shows when a file drag starts anywhere in the window (`useIsDraggingFile`).** An iframe swallows drag events, so the overlay has to be in place before the drag reaches it.
- **2026-10 — The whole detail dialog blocks drops.** The dialog renders inside the library drop zone, and React events from portals bubble to React parents.
- **2026-10 — Website thumbnails are compressed like images.**
- **2026-10 — Videos are compressed in the browser (`mediabunny`), not on a server.** It costs nothing to run, the file never leaves the device, and later cloud uploads are smaller. A server would need `ffmpeg`, which Cloudflare Workers can't run. `mediabunny` is imported on first use, because it is about half of the app's script and most pages never compress or sample a video.
- **2026-10 — The FLIP moves the viewer media, not the dialog.** The dialog covers the whole screen, so only the picture has a card to fly from. The popup's own CSS fade is turned off while it flies, because it would fade the media too; the toolbar and panel (`data-flip-chrome`) fade on their own. Base UI only waits for the popup's own animations before it unmounts, so the close adds an empty animation on the popup to hold it until the media lands.
- **2026-10 — Far grid cards unmount their media instead of hiding it.** Unmounting frees the decoded image, the video decoder and the blob URL. `display: none` on the card would break the grid, because it would measure as 0px tall. Cards stay in the DOM, so this is not full virtual scrolling (see the 2026-12 decision below).
- **2026-12 — Every card stays in the DOM, but the browser skips drawing the far ones.** Cards with a fixed shape use `content-visibility: auto`, and a far card goes without its hover blur. Find in page, Tab, select all and the detail dialog's fly-in keep working. Rendering only the visible cards was left out: find in page would miss every card off screen, and the gain looks small. It was not built; a 500-source library, with a quarter of the cards, answers the first selection click about 0.1 s sooner than a 2,000-source one. Text cards are not skipped, because their height comes from their text. _(AI, 2026-12-16)_
- **2026-12 — Our own column placement (`masonry-placer.ts`) replaces `masonry-layout`.** The library measured and moved every card again on each render, one forced layout per card, so one selection click took about 2 seconds with 2,000 sources. Ours gets the heights from one `ResizeObserver`, writes only what moved, and slides only the cards near the screen. The order is the same: card `i` goes to column `i % columns`. _(AI, 2026-12-16)_
- **2026-12 — Hidden blurs are off, not see-through.** Chrome keeps a GPU layer for each `backdrop-filter`, even at opacity 0. Each card has eight, so they turn on only while they show. _(AI, 2026-12-16)_
- **2026-12 — Saving a palette updates the cached lists and does not refetch.** It changes one field of one source, and the tag canvas saves many in a row. _(AI, 2026-12-16)_
- **2026-10 — `useInView` shares one `IntersectionObserver` per option set**, because hundreds of cards each owning one is much slower.
- **2026-10 — Drop feedback is "Stage": the grid sinks, a card steps forward.** Picked from a prototype round. Scale `0.96` from the center of the visible part, veil `bg/55` with a 4px blur, card scales `0.96 → 1`; enter `duration-slow`, exit `duration-base`, `ease-out-quart`. The spacing between the collection bar and the grid is the bar's `mb-5`, not padding on the drop zone, so the veil hugs the grid. Rejected: the old dashed border (it sat on the card edges and its pill covered the action dock), a cursor-following chip (easy to miss while looking at the grid), a top pill or label row (covered the first row of cards, and never says the size limit).
- **2026-10 — The drop veil covers one screen, not the whole grid.** The veil sticks to the top of the screen inside a box the size of the grid, so the blur never covers more than one screen, even in a very tall library. The blur is only on while dragging, because an idle `backdrop-filter` still keeps a GPU layer alive. The file count is read on `dragenter` of the drop zone only until the drag is active, not on every element in the window. The card and the scale origin follow scroll once per frame while dragging.
- **2026-10 — SVG is drawn only with `<img>`.** An SVG can contain scripts, and `<img>` never runs them. Never inline it, or put it in an `<iframe>` or `<object>`. A user can still open the picture in its own tab, so it is shown through a data URL (see the 2026-12 decision below). When files move to the cloud (R2), serve SVG with its own content type, `X-Content-Type-Options: nosniff` and `Content-Security-Policy: sandbox`. "Copy image" also loads it through `<img>` before it draws it on a canvas.
- **2026-12 — A stored file that can run script is shown through a data URL, not a blob URL** (`createMediaUrl`). A blob URL has Mado's origin, so an SVG opened with "Open image in new tab" could run its scripts and read the library. A data URL page has no origin. Only plain `image/*`, `video/*` and `audio/*` types keep a blob URL; SVG, any `+xml` type and any other type an imported record claims get a data URL. Rejected: a Content-Security-Policy with nonces, which blob pages would inherit, because the whole app would need nonces on its inline scripts first. _(AI, 2026-12-18)_
- **2026-10 — No SVG size parsing.** We expected browsers to report `0` for an SVG with only a `viewBox`. Chromium and WebKit report the `viewBox` size (300×100 for `viewBox="0 0 300 100"`), so the cards are already right. Rejected: reading the root tag ourselves. Build it only if a browser stores `0`.
- **2026-10 — Text lives in the record, not in OPFS.** A text source needs the one file slot for its thumbnail, like a website. The card can show its first sentence on first paint with no file read, which the grid needs for the right height. Search can read it later, and when sources move to the cloud (Postgres + R2), the text goes into a Postgres column and only the thumbnail goes to R2.
- **2026-10 — "Add markdown" builds a `.md` File and uses the normal add path (`toNoteFile`).** A typed note is then the same as a dropped file: same validation, same record, same errors, and no new storage code. Rejected: creating an empty source and opening the editor, because empty text can't be saved and a blank card shows no first sentence.
- **2026-10 — Plain editing, not a rich editor.** A text box with the raw Markdown keeps the file the user downloads exactly as they typed it. A rich editor is a big dependency and can change the Markdown when it writes it back.
- **2026-10 — Markdown with `react-markdown` + `remark-gfm`, without `rehype-raw`.** It never turns raw HTML into elements and drops `javascript:` links, so no sanitizer is needed.
- **2026-10 — Thumbnails can be videos.** The card, panel and viewer pick `<video>` or `<img>` from the thumbnail's `mimeType`, not from the source's kind.
- **2026-11 — Fonts are one source per family, grouped by file name.** Designers think in families, and a card per weight would flood the grid. No font parser: the file name is enough for most fonts, and the user can fix a name. Rejected: joining a later drop to an existing family by name, because two different fonts can share a name like "Display".
- **2026-11 — A font's cover is a sentence the user can change, drawn in a style the user can pick.** No thumbnail and no image replacement: the letters are the point.
- **2026-11 — The font card is white, fixed 4:3, centered, with a footer; a text card is muted paper that grows.** Both show a sentence in a serif, so the font card needs a look that tells it apart without hovering. Rejected: an "Aa" badge, which covers the sentence.
- **2026-11 — The font viewer is "Poster", picked from a prototype round.** The card grows into the viewer like an image, so the FLIP is clean, and editing lives in the sidebar. Rejected: "Sheet" (a paper sheet with the sentence edited in place: too close to a text source) and "Tester" (one row per style: long sentences were cut, and a 1-style font looked empty).
- **2026-11 — Font files are checked by loading them with `FontFace`.** It is the only check that the browser can draw the file, and it needs no parser.
- **2026-11 — Adding styles to a font uses the replace drop zone and mutation key.** A font has no file to replace, so the same toolbar button, drop overlay and busy state do the job.
- **2026-11 — The "Below" caption sits outside the `data-source-card` box.** The detail dialog flies from that box, so it must hold only the media. In "On hover" the `<figure>` is still that box. In "Below" it wraps the box and a `<figcaption>`, because a figcaption must be a direct child of its figure.
- **2026-11 — The caption uses the app font, not the serif "Fig." style** from the bookshelf prototype. A name under every card is UI, not book content.
- **2026-11 — The user's own tag groups replace the five fixed facets.** Users found a fixed list and a long starter menu in the way. Groups live in the tag string (`group:name`), so there is still no new store, and moving a tag rewrites it on every source in one locked save. A group exists while a tag uses it, so there are no empty groups to store. Old tags made with facets were not converted: there were no users yet. Rejected: a groups table with ids (a new store, a migration, and an agent would have to look up ids).
- **2026-11 — The browser's `datalist` is replaced by the shadcn Combobox, chips parts only.** The `datalist` can't be styled and showed every starter tag at once. The shadcn `base-vega` Combobox is Base UI underneath, which the app already uses, so no new package. Rejected: `cmdk`, a command list that doesn't hold values, so the chips and Backspace would be ours to build.
- **2026-11 — Drag with `@dnd-kit/core`, pointer only.** It gives a drag copy that follows the pointer and drop boxes that light up. The keyboard sensor was dropped: its arrow keys move by pixels, not by group, and the group menu already does the job. Rejected: the browser's own `draggable` (can't style the drag image, poor on touch).
- **2026-11 — Colors are worked out, not tagged.** The image already holds them, so they're exact, free and need no AI. They are worked out when the panel first shows a source, not on upload, so old sources get them with the same code.
- **2026-11 — Tags are back, with a filter.** This answers the decision below: tags now have a use (filtering), and AI fills them later. A tag is a string on the source, not a record in a tags table. Strings need no new store, no migration and no new `LibraryStore` method, and an agent can edit them in a desktop source file. Cost: renaming a tag means rewriting every source that has it.
- **2026-11 — The filter uses AND.** Designers narrow a board down; OR makes the list grow.
- **2026-11 — AI writes to `suggestedTags`, never to `tags`.** The roadmap rule is that AI only suggests. AI never changes collections either: folders are the user's own way of sorting.
- **2026-10 — Tags are removed from the UI.** A source can be in many collections, so tags were a second way to group the same things, and nothing read them (no search, no filter). The `tags` field stays on the record, always `[]` for new sources, so old data and old exports still load without a migration. Bring tags back only with a way to use them, such as filtering inside a collection.

## Known gaps

- Copy image: a paste into Figma and a real clipboard write in Safari, Firefox and the desktop app were not checked. The PNG itself was checked in Chromium and WebKit.
- Copy image: an SVG is copied at the size the browser reports, so a small icon gives a small PNG. Chromium and WebKit report different sizes when an SVG has only a `viewBox`.
- Copy image: Cmd/Ctrl+C does not copy from inside the detail dialog. Use its button.
- Fonts: the family, weight and style are guessed from the file name. `font-final-v2.otf` becomes the family "font-final-v2", and a wrong weight can't be changed in the app; remove the style and rename the file.
- Fonts: a later drop never joins an existing family. Use **+ Add styles** on that font.
- Fonts: variable fonts get 100–900; their real axes are not read, and there is no weight slider.
- Fonts: loaded faces stay in `document.fonts` until reload, except a removed style. A huge CJK library could use a lot of memory.
- Fonts: search results show a font with the website icon (the search list has no font icon yet).
- Fonts: when sharing comes, sharing a paid font with a client may break its license.

- Every card stays in the DOM. 2,000 sources are fine; many thousands are not measured.
- While a file drag scales the grid, fixed elements inside it (like the selection bar) move with the grid until the drag ends.
- An SVG that loads external fonts or images shows without them, because `<img>` never loads them.
- SVG card shapes were measured in Chromium and WebKit only. Firefox is not measured.
- A black SVG on a transparent background can be hard to see on a dark card. Not checked in the dark theme yet.
- If a compression is reading a file at the moment a replace deletes it, the compression fails silently. There's no toast, and the new file still gets its own compression.
- A single tag can't be renamed or deleted across the library. Only its group can change (Settings → Tags).
- Settings → Tags has no search box, so a long tag list means scrolling.
- Phones can drag tags, but a swipe that starts on a tag name drags instead of scrolling the list.
- Colors are used only by the tag canvas's label gradients: no filter by color, no palette cards.
- Search reads names only, not tags.
- Export keeps `tags` but not `suggestedTags`, so suggestions not yet accepted are lost in an export and import.
- A rejected suggestion is not remembered, so AI can suggest it again.

## Planned

- **More file types** (see "More file types" in `docs/roadmap.md`). Text (`.txt`, `.md`) and fonts are done; PDF and voice come next.
- **Text sources, later:** search inside the text, a way to remove a thumbnail, and files that are not UTF-8 (today they show broken letters).
- **Drop a folder.** Dropping a folder on the library runs the same import as Settings → Data (see `import.spec.md`). It needs `webkitGetAsEntry` to read the folder from the drop.
- **A more fun embed loading state.** While an embedded site loads in the detail dialog, show something friendly and human instead of a plain wait. Idea: two drawn eyes that look around, as if searching for the page.
- **Colors, what's left** (roadmap phase 1). Filter by color, and palette cards on the canvas. AI suggestions for tags start on desktop (see `docs/roadmap.md`).
