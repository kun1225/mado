# Mado

Mado is a design inspiration curation app.

## Workspace

- `apps/web` — TanStack Start web application
- `apps/api` — Hono API
- `apps/desktop` — Electron app for macOS
- `apps/motion` — Remotion, renders the link preview image
- `packages/ui` — shared React components

Read [`AGENTS.md`](AGENTS.md) for where code goes and how files are named.

## Development

Use pnpm 11.25.0. `pnpm install` downloads the project's Node 24 runtime,
and pnpm uses it for project scripts.

Install dependencies:

```sh
pnpm install
pnpm --filter api install-browser
```

The browser is required for website screenshots.

Run the web application and API:

```sh
pnpm dev
```

Run one application:

```sh
pnpm --filter web dev
pnpm --filter api dev
```

The web application uses port `3100`.

The API uses port `4000`.
Set `VITE_API_ORIGIN` in the web app when the API uses another origin.
Set `WEB_ORIGIN` in the API when the web app uses another origin.

Health check:

```sh
curl http://localhost:4000/api/health
```
