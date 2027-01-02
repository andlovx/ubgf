# Development documentation

Additional development documentation for UBGF. `CLAUDE.md` in the repository root gives the overview (commands, architecture, permission model); the documents here go deeper on individual topics.

## Documents

- [Charts in pages](charts.md): the `chart` block format for line and bar charts in a page, and how the client draws them. Read before writing a chart or changing how page content is shown.
- [Coding standard](coding-standard.md): how to structure and name new TypeScript code. Read before adding code.
- [Deploying the site](deployment.md): a production setup with systemd, nginx and Let's Encrypt; configuration, how content changes are committed and exchanged with GitHub, updating, backups and troubleshooting. Read before installing or updating a server.
- [Importing the old site](importing-the-old-site.md): running `npm run import:ubgf`, what to review afterwards, and how the conversion works. Read before importing or changing `tools/import/`.
- [Logging in](login-providers.md): login with Google, Facebook or a password; applying for membership and approving applications; what is stored about a user, how passwords are stored and guessing is slowed down, registering the site with each provider, and common errors. Read when setting up or debugging login.
- [Results: ranking, Poängjakten and tournaments](results.md): where the players and tournaments are stored, how everything is computed from them, which pages "Räkna om allt" writes, and how the numbers are kept equal to the earlier program's. Read before touching anything named `Results*`, `Rating*`, `PointsRace` or `Tournament*`.

When adding a document, list it here with one line saying what it covers:

```md
- [Title](file-name.md): what it covers and when to read it.
```

## Conventions

- One topic per Markdown file, named in lower-case with hyphens (`deployment.md`, `oauth-setup.md`).
- Keep this index up to date: it is what readers (and Claude Code) use to find the relevant document.
- Document what the code cannot tell you: decisions and their reasons, procedures, constraints. Do not restate the code.
- When a change makes a document wrong, update the document in the same change.
