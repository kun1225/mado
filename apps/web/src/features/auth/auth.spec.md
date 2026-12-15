# Auth

## Purpose

Signing in is optional. Guests use the app fully with data on this device. An account keeps each user's local data apart now, and is the base for cloud backup later.

**Depends on:** `storage`, `flags`. **Used by:** every `(app)` page, and the `settings` panel, which hosts every auth form. See `apps/web/ARCHITECTURE.md`.

## Behavior

- Guests are never sent to sign-in. There are no auth pages. Sign-in lives in the settings panel (see `settings.spec.md`).
- **Google is the only way in.** "Continue with Google" → choose a Google account → back to the same page, signed in. A first-time user gets a Mado account in the same step. The button says "Connecting…" and ignores more clicks until the browser leaves. If Back restores the page, the button works again.
- A verified email user who signs in with Google using the same email keeps the same user ID and local library.
- If Google sign-in fails or is canceled, the same page reopens the account panel with fixed copy: "Google sign-in was canceled", "This email already has an unfinished Mado account. Contact support." (an unverified email user), or a generic retry message. Raw provider text is never shown.
- Signing in with Google does not move guest saves into the account. When this device has guest saves, Settings, Account shows a button that copies them (see `import.spec.md`). The guest library stays, and shows again after sign-out.
- **Email and password (paused, off by default).** With the switch on: sign up → a verification email → its link opens the panel with "Your email is verified" → sign in. Signing in before verifying offers to resend the link, at most once a minute. Forgot password → a reset link → the link opens the panel on "Choose a new password" → the form switches to sign-in. With it off, the API rejects email sign-in and sign-up, and the reset and verification routes return 404, so nothing can send an email.
- After sign-in, the current page fully reloads without the settings params, but only if it's a safe `/library…` or `/collection…` path. Otherwise it goes to `/library`.
- A 429 reply shows "Too many tries. Please wait a minute."
- Sign-out clears the query cache and fully reloads to `/library`, which shows the guest library.
- If the account changes in any other way (for example in another tab), the page fully reloads to `/library`.
- The session is asked for once per page load. Opening settings, switching tabs or changing filters reuses it, so they never wait on the API.
- A signed-in user can change their name in Settings, Account. It is trimmed, must be 1 to 100 characters, and the API checks the same rule. The new name shows at once, without a reload.
- Every account has a plan, `free` or `paid`, in `user.plan`. A new account starts on `free`. The session returns it, so the web knows it without another request. No one can change their own plan: `update-user` and sign-up ignore it. Today the owner sets `paid` by hand in the database, and payments will set it later.

## Decisions

- **2026-10 — Auth is optional, and guests keep local data.** The product is local-first.
- **2026-10 — Sign-up and password reset reply the same way whether or not the email exists**, so the forms can't reveal who has an account.
- **2026-10 — `safeReturnTo` allows only app paths** and rejects `//`, `\`, control characters and paths that climb out with `..`. This blocks open redirects.
- **2026-10 — An account change forces a full reload**, so pending local writes can't land in the wrong account's database.
- **2026-10 — The session is checked on the server** with `Cache-Control: private, no-store`, so a shared cache never serves one user's session to another.
- **2026-10 — Auth forms live in the settings panel, not on their own pages.** Signing in is optional, so it should not take the user away from their library.
- **2026-10 — Email links point at `/library?settings=account&…`.** These params must stay stable, because links in old emails still use them. Links from before this change (`/verify-email`, `/reset-password`) now 404. They expired within an hour anyway.
- **2026-10 — Email and password sign-up and sign-in are paused.** Google is the only way in. The email code stays, behind the `authEmailPassword` flag (off by default), so it can come back without a rewrite. See `docs/plans/done/google-sign-in-plan.md`.
- **2026-10 — With email off, the reset and verification routes go in `disabledPaths`.** Better Auth's `emailAndPassword.enabled` blocks only sign-in and sign-up, and the other routes could still be used to send emails to anyone.
- **2026-10 — Google links to an existing user only when both emails are verified and match.** Otherwise someone could sign up with another person's email first and take over their account later. Different-email linking and trusted providers stay off.
- **2026-10 — Google uses a full-page redirect, not a popup.** The return is a fresh page load, so the right account storage is picked before any library data shows.
- **2026-10 — Google errors show fixed copy keyed by the error code.** The code arrives in the URL, so anyone can edit it.
- **2026-10 — Google sign-in has its own flag, `authGoogle` (off by default, see `flags.spec.md`).** With it off, the API registers no Google provider and needs no Google credentials, so a hidden button is not the only gate. If every sign-in flag is off, settings hides the Account tab from guests and the app stays in guest mode.
- **2026-11 — With every sign-in flag off, the server skips the session check** and everyone is a guest. No one can have a session then, so asking the API would only fail when it is offline. This lets the site launch before the API is online.
- **2026-11 — The session is cached in React Query for the page's life.** The settings panel lives in the URL, so every open and tab click re-ran `beforeLoad`, and a slow `get-session` froze the panel. Sign-in and sign-out reload the page, and `SignedInGuard` catches a switch in another tab, so a page-long cache misses nothing. _(AI, 2026-11-30)_
- **2026-11 — The API checks a renamed name in a Better Auth `user.update.before` hook.** Better Auth saves any name `update-user` sends, so the client check alone could be skipped. _(AI, 2026-11-30)_
- **2026-12 — The plan is one `plan` column on `user`, a Better Auth additional field with `input: false`.** One column is enough to gate sync now, and a payment webhook can set it later without changing the code that reads it. `input: false` keeps the plan out of every request a user can send. There is no admin role yet, because nothing only an admin can do exists. _(AI, 2026-12-06)_
- **2026-12 — A session is read with its user in one query** (`advanced.database.joins`, with Drizzle relations in `auth.model.ts`). Every sync request checks the session, and the database is in one region, so each extra query added about 230 ms. _(AI, 2026-12-09)_
- **2026-12 — `get-session` is not rate limited.** It runs on every page load, and the database-backed limiter added a read and a write each time. It sends no email and a session token can't be guessed, so a limit protects nothing there. _(AI, 2026-12-09)_
- **2026-10 — In development, the app runs as a guest by default** (`VITE_DEV_AUTH_BYPASS`), so it works without the auth API. Set it to `false` to test real login. It can never be on in production.

## Known gaps

- After sign-in, the library page doesn't say where the guest saves went. Only Settings, Account does.
- A user who signed in earlier sees the guest library while sign-in is off. Their account data stays on the device and comes back when sign-in is on again.
- An unverified email user can't get in while email is paused. Neither can an email user whose Google account uses another email. Mado has no real users yet, so no one is locked out.
- Verify and reset links sent before the switch return 404. They expire within an hour.
- A bad or lost OAuth state returns to `/library`, not the page the user started on.
