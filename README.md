# UBGF

The website of Uppsala Backgammon Förening, the backgammon club in Uppsala. It is a small content management system: administrators write pages in the browser, members log in with Google, Facebook or a password to read members' pages, and everyone else sees the public ones. The interface is in Swedish.

## Features

- **Pages** are Markdown files. Each page is public, for logged-in users, or for administrators only (a draft).
- **Page editor** with a formatted mode (toolbar for headings, lists, links, tables and images) and a raw Markdown mode with live preview.
- **Image uploads** from the editor.
- **Login with Google, Facebook or a password.** Passwords are stored as one-way hashes and guessing is slowed down; only members, added or approved by an administrator, can log in.
- **Applying for membership** on a Bli medlem page, through Google, Facebook or a password; administrators approve applications under Admin.
- **Three roles:** users, administrators who manage pages, settings and users, and root users who also manage administrators.
- **Light and dark mode** that follows the device, with a switch.
- **Works on phones, tablets and desktops.**

## Getting started

You need Node 22 or later.

```sh
npm install
cp .env.example .env
```

For local work without Google or Facebook credentials, set these two in `.env`:

```sh
SUPER_USERS="Your Name <you@example.com>"
DEV_LOGIN=1
```

Then start the site:

```sh
npm run dev
```

Open <http://localhost:5173> and log in at "Logga in" with the email address from `SUPER_USERS`. `DEV_LOGIN` lets you log in as any existing user without a password; it has no effect in production.

## Commands

Run from the repository root.

| command | what it does |
| --- | --- |
| `npm run dev` | Start the server (port 3000) and the client (port 5173) with reloading. |
| `npm run build` | Build the server and the client for production. |
| `npm start` | Run the built server. With `NODE_ENV=production` it also serves the built client. |
| `npm test` | Run the server tests. |
| `npm run lint` | Lint the whole repository. |
| `npm run typecheck` | Type-check the server, the client and the tools. |
| `npm run import:ubgf` | Import pages from the old site; see `tools/import/`. |

## Configuration

Configuration is environment variables in `.env` in the repository root. `.env.example` describes all of them. The important ones:

| variable | meaning |
| --- | --- |
| `PUBLIC_URL` | The address visitors use. Login callback addresses are built from it. |
| `SESSION_SECRET` | Required in production. |
| `SUPER_USERS` | The root users, as `Name <email>`, comma-separated. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Enable login with Google. |
| `FACEBOOK_CLIENT_ID`, `FACEBOOK_CLIENT_SECRET` | Enable login with Facebook. |

## How it is put together

```
server/    Express server in TypeScript: API, login, page rendering
client/    React single-page client, built with Vite and MUI
content/   The pages (Markdown) and uploaded images
tools/     Maintenance scripts: old-site import, certificate renewal
docs/      Development documentation
data/      The SQLite database (created on first start, not in git)
```

The server keeps users, sessions and settings in SQLite, and reads pages straight from the files in `content/pages`, so a page can also be edited with a text editor. Markdown is rendered and sanitized on the server.

## Documentation

- [Deploying the site](docs/deployment.md): a production setup with systemd, nginx and Let's Encrypt.
- [Logging in](docs/login-providers.md): Google, Facebook and passwords.
- [Importing the old site](docs/importing-the-old-site.md): copying pages from <http://ubgf.se/>.
- [Coding standard](docs/coding-standard.md): how new code should be structured.
- [CLAUDE.md](CLAUDE.md): the architecture in more detail, written as guidance for Claude Code but useful to anyone working on the code.
