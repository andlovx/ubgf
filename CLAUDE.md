# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

UBGF is a small CMS: a TypeScript Express server (`server/`) and a React single-page client (`client/`), organised as npm workspaces. Users log in with Google or Facebook. Pages are Markdown files rendered on the server.

## Commands

Run from the repository root (Node 22+).

```sh
npm install
npm run dev         # server on :3000 (tsx watch) + Vite on :5173; open http://localhost:5173
npm run build       # server -> server/dist, client -> client/dist
npm start           # run the built server; set NODE_ENV=production to also serve client/dist
npm test            # vitest (server only; the client has no tests)
npm run lint        # eslint, whole repo
npm run typecheck   # tsc --noEmit for both workspaces
```

Single test file or test name:

```sh
npm test -w server -- test/pages.test.ts
npm test -w server -- -t "lets ordinary users"
```

Add dependencies to a workspace with `npm install <pkg> -w server` (or `-w client`).

Configuration is environment variables, loaded from `.env` in the repository root; `.env.example` documents all of them. For local work without OAuth credentials, set `DEV_LOGIN=1` and put your email in `ADMIN_EMAILS`: the login page then offers a password-less login.

## Architecture

### Where data lives

- **SQLite** (`data/ubgf.sqlite`, git-ignored) holds settings, users and sessions. Schema changes go in the `MIGRATIONS` array in `server/src/db.ts`: append a new entry, never edit an existing one (`PRAGMA user_version` tracks how many have run).
- **Pages are files**, not database rows: `content/pages/<slug>.md` with YAML front matter (`title`, `visibility`). They are committed to git and may be edited outside the app.
- Settings are a fixed set of keys defined by `SETTING_DEFAULTS` in `db.ts`. They are all readable without login, so secrets do not belong there. Adding a setting means adding it there and to the `Settings` type in `client/src/api.ts`.

### Server (`server/src`)

`index.ts` wires real dependencies together; `app.ts` exports `createApp(config, db, pages)`, which takes everything injected so tests can build an app with an in-memory database and a temporary pages directory.

- `auth.ts`: sessions (stored in SQLite through `sessionStore.ts`), Passport strategies and the `/auth/*` routes. A provider is only registered when its credentials are configured. Exports the `requireAdmin` guard.
- `api.ts`: every `/api/*` route.
- `pages.ts`: `PageStore` (file access plus the render cache), Markdown rendering, and `canView`.

### Permission model

There are two roles, `user` and `admin`, and three page visibilities:

| visibility | who can read |
| --- | --- |
| `public` | everyone, including anonymous visitors |
| `users` | any logged-in user |
| `admins` | administrators only (used as the draft state) |

- `canView` in `pages.ts` is the single read check; all writes (pages, settings, user roles) go through `requireAdmin`. The client hides admin UI but enforces nothing.
- A page whose front matter has a missing or unknown `visibility` is treated as `admins`, so a malformed file is never published by accident.
- For a page the visitor may not read, the API returns 401 for `users` pages (the client then shows the login form) and 404 for `admins` pages, so drafts are indistinguishable from missing pages.
- Admins are bootstrapped through `ADMIN_EMAILS`: a matching email is promoted at login. That only promotes; demotion is done in the admin UI. Unverified Google emails are discarded before the match.
- The user row is re-read on every request, so a role change takes effect immediately.
- Accounts are keyed by `(provider, provider_id)`. The same person logging in through Google and Facebook gets two separate accounts.

### Page rendering and cache

`PageStore.get` renders Markdown with `marked`, sanitizes the HTML with `sanitize-html`, and caches the result in memory per slug. Each read stats the file and re-renders when the mtime changed, which is what lets pages be edited on disk without a restart. The client injects this HTML with `dangerouslySetInnerHTML`, so the sanitizing step in `renderMarkdown` is what makes that safe; widen `SANITIZE_OPTIONS` with care.

Slugs are file names. `isValidSlug` (lower-case letters, digits, single hyphens) is what keeps page paths inside the pages directory, so pages are flat: no nested paths.

### Client (`client/src`)

`session.tsx` provides one context with the current user, enabled login providers, settings and the list of visible pages. Call its `refresh()` after anything that changes them (login, logout, saving a page or settings). `api.ts` is the typed wrapper around every endpoint and mirrors the server's response shapes by hand; the two workspaces share no code.

Routes: `/` shows the page named by the `home_page` setting, `/p/:slug` shows a page, `/p/:slug/edit` and `/new` are the editor, `/admin` has settings and user roles.

### Development vs production

In development the browser talks only to Vite (:5173), which proxies `/api` and `/auth` to Express. `PUBLIC_URL` must therefore be the Vite origin, since OAuth callback URLs are built from it and the session cookie belongs to that origin. In production (`NODE_ENV=production`) Express serves `client/dist` itself, with a fallback to `index.html` for client-side routes, and `SESSION_SECRET` is required. An `https://` `PUBLIC_URL` turns on secure cookies and `trust proxy`.

CSRF protection for the JSON API is the session cookie's `SameSite=Lax` attribute; there are no CSRF tokens.
