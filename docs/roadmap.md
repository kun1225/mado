# Roadmap

What we plan to build, in rough order. Details for near-term work live in each feature's spec (`## Planned`, or the whole spec for a feature that isn't built yet). Bigger ideas live here until they get their own spec.

## Where Mado is going

Mado is a brand design tool for solo brand designers, built around AI. You collect ideas, sort them by brand facets, and turn them into 2–3 brand directions on a canvas. Then you show the client why each direction works.

Every step of the product fits one step of a designer's work:

```text
Brief → Collect → Make sense → Directions → Present → Pick
(project) (library) (facets + AI) (canvas + AI)  (share)  (client vote)
```

Rules that shape every phase:

- **Solo designers first.** Teams come later. A share link is enough for clients.
- **AI only suggests.** Each AI result can be accepted, edited or rejected. The designer has the final say.
- **AI shows its sources.** Every direction or strategy point links to the sources it came from. Clients pay for the reasons, not for the moodboard.
- **Free is local, paid is cloud.** The library, facets, projects and canvas are free and stay on the device. AI, cloud backup and client links are paid, because they cost us money per use.
- **AI is opt-in.** Turning AI on means sending images and text to an AI API, so the user chooses it.

## Phases

Each phase ships alone. Mado is a side project, so phases are small.

| #     | Phase                  | What ships                                                                                                                                | Needs cloud?              | Spec                                                                                                                                         |
| ----- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | Launch + Now/Next      | Mado branding and landing page (launch), copy an image to paste in Figma, drop a folder to import, a more fun embed loading state         | No                        | [`sources.spec.md`](../apps/web/src/features/sources/sources.spec.md)                                                                        |
| 1     | Facets                 | Tag sources, in tag groups the user names. A color palette taken from images on the device. Filter by tag                                 | No                        | [`sources.spec.md`](../apps/web/src/features/sources/sources.spec.md)                                                                        |
| 2     | Brand project + canvas | A project per client brand with a brief, picked sources and many canvases. A canvas with sources, text, frames, groups, and copy to Figma | No                        | [`projects.spec.md`](../apps/web/src/features/projects/projects.spec.md), [`canvas.spec.md`](../apps/web/src/features/canvas/canvas.spec.md) |
| 3     | Cloud base             | Accounts, media upload, two-way sync of one person's library across devices, AI credits                                                   | **Yes**, unlocks the rest | [`sync.spec.md`](../apps/web/src/features/sync/sync.spec.md)                                                                                 |
| 4     | AI understanding       | Fill facets with AI, related sources, search by feeling ("calm, warm, handmade"), pull out palette, type style and keywords               | Yes                       | —                                                                                                                                            |
| 5     | AI synthesis           | 2–3 brand directions placed on the canvas, and a strategy doc (positioning, personality, tone, do/don't). Both show their sources         | Yes, paid                 | —                                                                                                                                            |
| 6     | Present and share      | Present mode (frames become slides), a share link that works without an account, comments and votes on frames, client picks a direction   | Yes, paid                 | —                                                                                                                                            |
| 7     | AI images              | Mood images to fill gaps, mockups, logo sketches                                                                                          | Yes, paid                 | —                                                                                                                                            |
| Later | Teams                  | Shared libraries, permissions, collaboration, brand guideline export, Figma export                                                        | Yes                       | —                                                                                                                                            |

## Build order

Five things come next, in this order. After step 1, everything saves into the same cloud library through the same `/api/v1`.

| Order | What               | What it does                                                                                   | Needs |
| ----- | ------------------ | ---------------------------------------------------------------------------------------------- | ----- |
| 1     | Sync (phase 3)     | Accounts, media upload, and the same library on every device of one person                     | —     |
| 2     | macOS and iOS apps | macOS: Electron app that reuses the web UI. iOS: SwiftUI, with a share sheet "Save to Mado"    | Sync  |
| 3     | Browser extension  | Save the page, or an image or video you right-click, into your library without leaving the tab | Sync  |
| 4     | Canvas (phase 2)   | Brand projects and the canvas. Local first; sync carries them to other devices later           | —     |
| 5     | AI (phases 4–5)    | Understand sources, then brand directions and a strategy doc                                   | Sync  |

Why sync is first: the library lives in the browser today (IndexedDB and OPFS). No other client can reach it, so every client needs the cloud base. The sync is two-way, because the web app, iOS and macOS must show the same library, and a one-way backup is not enough. Changes travel both ways, but the server database is the source of truth, so the server's copy wins when two devices disagree. That means no merge logic to write. Design the records so new kinds (facets, projects, canvases) can sync later without a rewrite.

Why the apps come before the extension: the owner plans to build the AI features mainly on macOS, so the macOS app is where AI lives first. It can run the user's own Claude Code or Codex CLI (like Conductor does), which iOS cannot. The extension is a small web project, so it can move up if the native work takes longer than planned.

Why AI is last: it needs images on a server, so it needs the media upload from sync.

### In parallel: canvas and AI

These can run beside steps 1–3.

- **Canvas:** needs no cloud, so it can be built any time. First pick the canvas library (see "Open questions" and `canvas.spec.md`).
- **AI:** research only until sync ships. Pick providers, test prompts on real sources, and estimate the cost per use. Throwaway scripts are fine; nothing ships before phase 3.

## Small features

Small things that make the app nicer to use. Each one ships alone, any time.

- **Keyboard shortcuts.** Today the app has only a few: `Esc` clears the selection and closes the add panel, the arrow keys move through the detail dialog, `e` edits a text source, `Cmd/Ctrl+Enter` sends a form, and paste adds a source. A shortcut for search, selecting all, and deleting is missing. The full list goes in a spec when this is picked up.

## Launch (target: a few weeks from 2026-10)

The launch is Mado's own brand and the landing page, on top of the library we have today. Facets, projects and the canvas (phases 1–2) come after the launch.

- **Mado branding:** name story, logo, colors, type and tone of voice. A brand design tool must look like it was made by a brand designer.
- **Landing page:** tells the brand-tool story from this roadmap, and shows the library working today. v1 has six sections and no waitlist: see [`plans/landing-page-v1.md`](plans/landing-page-v1.md).

Why: the launch gets people using the free library and gets feedback before we spend months on the canvas. The rest of phase 0 (folder drop, the fun loading state) can ship whenever it's ready.

## More file types

Mado saves images, videos and websites today. Designers also collect words, fonts, documents and sound, so more types come in this order:

| Priority | Type                 | What it is                                                                                                                           |
| -------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 1        | Text (`.txt`, `.md`) | Notes, copy, brand voice, a client brief. A card shows the first lines; the detail dialog shows the whole text, with Markdown drawn. |
| 2        | Font                 | A card shows a type specimen in that font. Useful for the Type facet.                                                                |
| 3        | PDF                  | Brand guidelines and decks. A card shows page 1; the detail dialog scrolls the pages.                                                |
| 4        | Voice                | Audio notes and client calls. A card shows a waveform and a play button.                                                             |

Why text goes first: it is the cheapest to build (no codec, no preview image, nothing to compress) and it is the missing half of a brand project. The brief and the "why" behind a direction are words. Phase 4 AI reads text as easily as images, and the canvas can place text cards.

Why voice goes last: it needs a recorder or a transcript to be useful, and a transcript means AI (phase 4 or later).

Each type gets its own card and detail view, the same facets and tags as other sources, and the same drop, import and export paths. The spec of each type is written when it is picked up, in [`sources.spec.md`](../apps/web/src/features/sources/sources.spec.md).

## Order and why

1. **Facets before AI.** AI is only as useful as the facets it fills. Facets also make the free version better on their own.
2. **Project and canvas stay local.** They need no server, so they can be part of the free launch.
3. **Cloud comes before AI**, not after collaboration as planned before. AI needs images on a server, so the cloud base moves up.
4. **AI understanding before synthesis.** Directions are built from facets, embeddings and extracted palettes.
5. **Present and share after synthesis.** The thing worth showing a client is the direction and its reasons.
6. **AI images last.** They cost the most, are the hardest to make look good, and are the easiest to cut.
7. **Paid plans must be ready by phase 5.** That is where AI cost per use starts.
8. **Permissions and collaboration move to Later.** A solo designer doesn't need them.

## Decisions

- **2026-10 — The old "Whiteboard" item is now the project canvas.** A canvas lives inside a brand project, not on its own.
- **2026-10 — Fixed brand facets plus free tags,** not free tags only. Fixed facets let AI compare and group sources. _Replaced 2026-11: users name their own tag groups._
- **2026-10 — A brand project is the container for client work.** The library stays global; a project picks sources from it.
- **2026-10 — Cloud media storage: Cloudflare R2 (proposed).** Mado stores mostly images and short videos that are already compressed on the device. R2 has no fee for downloads, which matters for share links. Mux is built for streaming long videos and charges per minute, which Mado doesn't need.
- **2026-10 — Video compression stays in the browser.** It already runs there with `mediabunny`. It's free for us, keeps the free version local, and makes phase 3 uploads smaller. Compressing on a server needs `ffmpeg`, which Workers can't run.
- **2026-10 — Host the web app and the API on Cloudflare Workers (confirmed 2026-11).** One platform with R2, cheap for a side project. Postgres stays on a hosted service (Neon) and is reached through Hyperdrive. The API moved from Express to Hono, because Hono is built for Workers. See [`plans/done/cloudflare-deploy-plan.md`](plans/done/cloudflare-deploy-plan.md).

- **2026-10 — With an account, the server database is the source of truth.** Each device keeps a local copy so the app stays fast and works offline. It sends its changes up and pulls the server's state down. If two devices changed the same record, the server's copy wins. Without an account, the device is the source of truth.
- **2026-10 — Build order: sync, macOS and iOS apps, browser extension, canvas, AI.** All clients use `/api/v1`, so sync comes first, and it is two-way so every device shows the same library. Canvas and AI research run in parallel; see "Build order". This replaces the earlier order (backend, Chrome extension, then iOS and macOS).
- **2026-11 — macOS app: Electron, not SwiftUI or Tauri. iOS app: SwiftUI.** The macOS app must look like the web app and host the canvas, so it reuses the web UI; a SwiftUI rewrite would double the UI work, and Swift has no mature infinite-canvas library. The web app already depends on Chromium-first APIs (`mediabunny` on WebCodecs, OPFS, IndexedDB), and Electron ships the same Chromium we test with. The whole repo is TypeScript, so the main process can start the CLI with `child_process` and needs no Rust. Tauri (Safari's WKWebView) is smaller, and we pick it only if a one-day spike passes all four checks: large-file OPFS read and write, IndexedDB kept after a restart, `mediabunny` compressing real videos, and a smooth canvas with many images. iOS needs a native share sheet, so it stays SwiftUI and shares no code with macOS.
- **2026-11 — The macOS app runs the user's own Claude Code or Codex CLI** as a subprocess (`claude -p --output-format stream-json`, `codex exec`), signed in with the user's own login. Mado never reads or stores their OAuth token, because Anthropic does not allow third-party apps to offer claude.ai login. Re-read the current terms before shipping. The app ships as a notarized DMG, not on the Mac App Store, because the sandbox blocks running other CLIs.
- **2026-10 — Work happens on `main` directly.** Mado has one developer, so branches add steps without adding review.
- **2026-10 — More file types, text first.** `.txt` and `.md` come first, then font, PDF and voice. See "More file types" above.
- **2026-11 — Tags are strings on the source (`group:name` or a plain name), and AI only fills `suggestedTags`.** No tags table: it needs no new store, and an agent can edit tags in a desktop file. AI tagging starts in the macOS app with the user's own Claude Code, before sync. See `sources.spec.md`.
- **2026-11 — Tag groups are the user's own, not five fixed facets.** A fixed list and a long starter menu got in the way. Groups live in the tag string, so moving a tag rewrites it on every source. Colors are worked out from the image instead of tagged. See `sources.spec.md`.
- **2026-11 — No "spaces" (separate libraries inside one account) for now.** Projects will hold client work, accounts already keep libraries apart, and a space with collections and folders inside would be three levels to learn. Look again with teams, where a shared library is a real need.
- **2026-10 — Text sources live in IndexedDB, not OPFS.** The record keeps the text, so search can read it, and the one OPFS file is the optional thumbnail. In the cloud, the text goes into Postgres and the thumbnail into R2. See `sources.spec.md`.

## Open questions

- Canvas library: React Flow, tldraw or Excalidraw. See `canvas.spec.md`.
- AI providers: Claude for vision, tagging and writing. AI images (phase 7) need a second provider.
- Can people without an account comment on a shared link, or only view it?
- How the paid plan counts AI use (credits per action, or a monthly limit).
- Is saving from the browser extension free? It needs an account and cloud storage, which breaks "Free is local, paid is cloud".
- How the server decides which change is newer, and how deletes and moves sync: proposed in [`sync.spec.md`](../apps/web/src/features/sync/sync.spec.md) (D2 to D5), waiting for the owner to confirm.
- Guest data: a guest library should move into the account on sign-up. It is a known gap in `auth.spec.md`, and sync makes it a must. Planned as step 5 in `sync.spec.md`.
- Native apps: macOS is Electron and iOS is SwiftUI (see Decisions). Does the Tauri spike change that? Sign in with Apple is required on iOS if Google sign-in is offered.
