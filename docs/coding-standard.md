# Coding standard

Rules for TypeScript code in this repository.

## Favor classes

When adding TypeScript code, favor classes: put state and the functions that work on it together in a class, rather than writing loose module-level functions and variables.

**Exception: React code.** Components are function components using hooks, not class components, and hooks stay plain functions.

## One class per file

Put one class in each file when possible. Small types and helpers that only serve that class may live in the same file.

## Name the file after the class

The file has the same name as the class it contains, with the same capitalisation:

| class | file |
| --- | --- |
| `PageStore` | `PageStore.ts` |
| `SqliteSessionStore` | `SqliteSessionStore.ts` |

Files without a class keep lower-case names: entry points (`index.ts`, `main.tsx`), type-only files (`types.ts`) and tests.

## Keep React code separate in the client

In `client/src`, everything that imports React lives in `react/`. Other code lives in its own folder beside it (such as `api/`) and must not import React or anything from `react/`.

## Use MUI for the interface

Build the client's interface from MUI components, styled through the theme (`client/src/react/theme.ts`) or the `sx` prop. Do not add hand-written CSS for interface elements; `styles.css` is only for rendered Markdown.

## Formatting

Code is formatted with Prettier, with the settings in `.prettierrc.json` at the repository root: single quotes and lines of at most 100 characters. Run `npx prettier --write <file>` on the files you change; it picks up those settings. Some older files are not yet fully formatted, so format the files you touch rather than the whole repository, to keep changes small.
