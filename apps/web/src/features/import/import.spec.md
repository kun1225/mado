# Import

## Purpose

Bring a folder of images, videos, text and font files into the library, rebuild a library from an unzipped export, or copy the guest library into an account.

**Depends on:** `collections` (types), `export` (the `library.json` schema), `sources`, `storage`, `desktop` (only to skip the guest library there). **Used by:** `settings` (the Data and Account tabs). See `apps/web/ARCHITECTURE.md`.

## Behavior

- **Settings → Data → Import a folder** opens the browser's folder picker. Picking nothing does nothing.
- While it runs, the tab shows "Importing file 12 of 80…" and a bar. Closing the settings does not stop it. Export is off until it ends, and the other way round.
- It works offline.
- When it ends, a toast says what happened, for example "Imported 12 sources and 3 collections. 2 files were skipped." With nothing new: "Nothing new to import."
- One file that fails is counted ("1 file could not be saved.") and the rest go on. A full disk stops it: "Not enough space to import this folder."

### A folder from Export

The folder has `library.json` at its top (see `export.spec.md`).

- Every collection and source keeps its id, name, nesting, color, note, tags, link, site preview and dates.
- A source copied into several folders comes back as one source in all of them. Any copy of its file will do.
- **An id that is already here is skipped**, trash included. Importing your own export again changes nothing.
- A collection deleted after the export comes back: its tombstone (`deletedAt`) doesn't count as already here. Otherwise its sources would link to a deleted collection, and the next list would trash them.
- An image or video whose file is gone is skipped. A website without its thumbnail is kept as a link card.
- A text source reads its body from its `text` file, so an edit made to that file before importing is kept. A text source whose text file is gone is skipped; one whose thumbnail is gone is kept without it. A text file that is empty or over 1 MB counts as "could not be saved".
- A font gets new storage keys for its styles. A style whose file is gone is left out (and the cover goes back to the default when it was that style); a font with no style file left is skipped.
- A link to a collection that is nowhere (not in the file, not in the library) is dropped. A collection whose parent is gone moves to the top. A parent loop from a hand-edited file (A in B, B in A) is broken: the first collection of the loop moves to the top.
- Files are not compressed again. They were compressed before the export.
- A `library.json` that is broken or from a newer version falls back to the plain-folder rule, and the toast says so. Versions 1, 2 and 3 all import.

### A plain folder

- The folder you pick becomes a collection. Each subfolder becomes a folder inside it, at the same depth.
- Every image, video and `.txt`/`.md`/`.markdown` file becomes a source, saved the same way as a dropped file. A `.md` with no type still counts, by its extension.
- Other files (HTML, CSV, PDF, …), empty files, files over 512 MB and text files over 1 MB are skipped and counted. Hidden files (`.DS_Store`, anything inside a `.folder`) are skipped quietly.
- A folder with no images, videos or text files anywhere inside it does not become a collection.
- Font files in one folder that share a family name become one font source, like a drop. Fonts over 30 MB are skipped and counted. A style the browser can't read is left out, and its family is counted once as failed, so the result says something went wrong while the good styles still import.
- Folder names are cut to 100 characters (never inside an emoji).

### The guest library

- **Settings → Account → Copy to my account** copies the guest library on this device into the signed-in account. It starts only from this button (D16 in `sync.spec.md`), and works the same for free and paid accounts, also offline.
- The section shows only when someone is signed in and the guest library has a source (trash included) or a collection. The desktop app never shows it, because it has one library folder and no accounts.
- Everything is copied as it is: collections with their nesting, sources with tags, notes, colors and dates, the trash, and each main file, thumbnail and font style. Ids stay the same.
- The guest library is only read. It stays, and shows again after sign-out.
- **An id the account already has is skipped,** trash included, so a record in the account is never overwritten and a second run makes no copies. It picks up only what the guest saved since.
- A collection that was deleted in the account stays deleted. New guest sources in it arrive without that collection, and its folders move to the top, instead of going to the trash.
- A source that can't be saved is counted ("1 source could not be copied. Please try again.") and the rest go on. A full disk stops it. Running it again finishes the rest.
- When the guest library itself lost a file, the source is still copied, and the toast counts the missing file.
- With sync on, the copies sync when the run ends, like any other save.
- Each account on this device can take its own copy.

## Decisions

- **2026-10 — A folder, not a `.zip`.** `<input webkitdirectory>` works in every desktop browser and hands over files that stay on disk until read. Reading a big zip would need a streaming unzip library first.
- **2026-10 — Skip ids that already exist.** Replacing them could undo edits made after the export. Skipping makes import safe to run twice.
- **2026-10 — The picked folder becomes a collection** in a plain folder, so its files don't land loose in the library. An export's top folder is not a collection, because `library.json` already says where everything goes.
- **2026-10 — One source at a time.** It keeps memory low for a library of many GB and gives a steady progress bar.
- **2026-10 — A new `storageKey` for every imported file,** and records are saved with `add`, not `put`. If another tab saved the same id meanwhile, the import fails for that source instead of overwriting it or its file.
- **2026-10 — The plan is a pure function (`buildImportPlan`).** Every rule is tested without IndexedDB or OPFS.
- **2026-10 — Its own domain,** like `export`. It touches both `collections` and `sources`. Inside either one, it would add to the coupling between them.

- **2026-12 — Copying the guest library lives here, not in `sync`** _(AI)_. It works without sync, and it is an import: same save step (`saveSourceWithFiles`), same rule of skipping known ids.
- **2026-12 — The guest copy keeps its storage keys,** unlike an import _(AI)_. Each account has its own media folder, so keys can't clash, and a run cut short by a closed tab writes over its leftover file instead of leaving one nobody can find. It needs a Web Lock: a second tab's failed save would clean up the file the first tab just saved under the same key.
- **2026-12 — The trash is copied too** _(AI)_. Leaving it out would lose saves the user could still put back.

## Known gaps

- No drag and drop of a folder onto the library yet (see `sources.spec.md`).
- No `.zip` import. Users unzip first.
- Empty folders in a plain folder are lost, because the browser does not list them.
- Importing the same plain folder twice makes copies, since plain files have no ids.
- iPhone and iPad can't pick a folder.
- No cancel button.
- Copying the guest library uses its space twice on this device, because the guest copy stays.
- A copied source that was deleted for good in the account comes back when the copy runs again. With sync on, the next sync removes it again (see `sync.spec.md`).
- The guest button stays after everything is copied. Pressing it then says so.
