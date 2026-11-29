# Legal

The Privacy Policy and Terms of Service, so users know what Mado does with their data and what the rules are.

**Depends on:** `landing` (site origin for canonical links). **Used by:** `landing` (footer links).

## Behavior

- `/privacy` shows the Privacy Policy and `/terms` shows the Terms of Service. Both show a "Last updated" date.
- Each page has a header with "Mado" (links to `/`) and Privacy and Terms links. The current page's link is darker.
- Every contact line is a `mailto:` link to the owner's email.
- The landing footer links to both pages, and both are in `public/sitemap.xml`.
- The pages live outside `(app)`, so they load without a session check or the settings dialog.

## Decisions

- **D1** Mado is run by one person, so the pages say "the independent developer who makes and runs Mado" and name no company. _(you, 2026-11-29)_
- **D2** Contact email is `the.kunyang@gmail.com`. _(you, 2026-11-29)_
- **D3** No governing-law or court clause for now. _(you, 2026-11-29)_
- **D4** The text is written in JSX in the route files, not as data, so links (`mailto:`, the Privacy link in Terms) are plain elements. _(AI, 2026-11-29)_
- **D5** The Privacy Policy describes only what the code does today: site previews are fetched and not stored, feedback keeps an HMAC of the IP, sessions keep IP and user agent (better-auth), sync stores records but not files, no analytics. _(AI, 2026-11-29)_

## Update these pages when

- Mado starts collecting something new: media upload to R2, AI features that send images or text to an AI API, analytics, or payments.
- A new outside service gets user data (add it to "Services we use").
- Paid features ship (Terms: "Changes to Mado", "Limit of liability").
- Bump "Last updated" in the route file on every change.

## Known gaps

- There is no in-app button to delete an account. Users email us, and the owner deletes rows by hand.
- A lawyer has not reviewed this text.
