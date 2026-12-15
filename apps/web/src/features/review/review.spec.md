# Review

For a designer whose library got too big. It shows one random source at a time, and the designer keeps or deletes it, until every source is done.

**Depends on:** `sources`, `storage`, `shortcuts`. **Used by:** the library's Review tab. See `apps/web/ARCHITECTURE.md`.

## Behavior

- The **Review** tab (`/library/review`) shows one random source from the whole library, its name and its link, and how many are left.
- **Keep** (or `K`) marks the source as reviewed. **Delete** (or `Delete` / `Backspace`) moves it to the trash with an Undo toast. Then another random source shows.
- Undo puts the source back in the library, and it waits for a review again.
- Progress is saved. After a reload, only sources not yet kept or deleted show.
- When none are left, the page says "All reviewed". **Review everything again** makes every source wait for a review again.
- A source added later waits for a review.
- An image or a video shows in full. A website shows its preview image, not the live page. A text shows its whole text, and a font shows its cover sentence.
- An empty library says "Nothing here yet".

## Decisions

- **D1** Keeping sets `reviewedAt` on the source record. A big library takes more than one sitting, so progress must survive a reload, and a field on the record also syncs to other devices. It is optional, so there is no migration. `updatedAt` does not change, because keeping is not an edit. _(AI, 2026-12-15)_
- **D2** Delete moves to the trash, the same as everywhere else. Review is fast, so a wrong key must be easy to undo. _(AI, 2026-12-15)_
- **D3** The current source stays until the user decides. A sync or a finished compression refreshes the list behind it, and a new pick at that moment could make the user delete the wrong source. _(AI, 2026-12-15)_
- **D4** The keys are `K` and `Delete`, not the arrow keys. In the detail dialog the arrows move between sources, so here they would delete by habit. _(AI, 2026-12-15)_
- **D5** A website shows its stored image, not the live page, so moving on is fast and opens no outside page. _(AI, 2026-12-15)_
- **D6** Keep and Delete sit above the source. The Undo toast shows at the bottom after every delete and would cover them. _(AI, 2026-12-15)_

## Known gaps

- Export does not keep `reviewedAt`, so an imported library starts its review from the beginning.
- Keep has no Undo. Use **Review everything again**.
- It reviews the whole library only, not one collection or tag.
