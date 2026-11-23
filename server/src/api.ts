import express, { Router } from 'express';
import { requireAdmin } from './auth.js';
import { isSettingKey, type Db, type Settings, type User } from './db.js';
import {
  canView,
  isValidSlug,
  isVisibility,
  renderMarkdown,
  type Page,
  type PageSource,
  type PageStore,
} from './pages.js';

const MAX_MARKDOWN_LENGTH = 1_000_000;

function publicUser(user: User) {
  const { id, name, email, avatarUrl, role } = user;
  return { id, name, email, avatarUrl, role };
}

function pageSummary(page: Page) {
  const { slug, title, visibility, updatedAt } = page;
  return { slug, title, visibility, updatedAt };
}

/** Returns an error message, or the validated page source. */
function parsePageBody(body: unknown): PageSource | string {
  const { title, visibility, markdown } = (body ?? {}) as Record<string, unknown>;
  if (typeof title !== 'string' || !title.trim() || title.length > 200) {
    return 'title must be a non-empty string of at most 200 characters';
  }
  if (!isVisibility(visibility)) return 'visibility must be public, users or admins';
  if (typeof markdown !== 'string' || markdown.length > MAX_MARKDOWN_LENGTH) {
    return 'markdown must be a string of at most 1,000,000 characters';
  }
  return { title: title.trim(), visibility, markdown };
}

export function createApi(db: Db, pages: PageStore, providers: string[]): Router {
  const api = Router();
  api.use(express.json({ limit: '2mb' }));

  api.get('/me', (req, res) => {
    res.json({ user: req.user ? publicUser(req.user) : null, providers });
  });

  // --- settings -----------------------------------------------------------

  api.get('/settings', (_req, res) => {
    res.json(db.getSettings());
  });

  api.put('/settings', requireAdmin, (req, res) => {
    const values: Partial<Settings> = {};
    for (const [key, value] of Object.entries((req.body ?? {}) as Record<string, unknown>)) {
      if (!isSettingKey(key)) {
        res.status(400).json({ error: `Unknown setting: ${key}` });
        return;
      }
      if (typeof value !== 'string' || value.length > 500) {
        res.status(400).json({ error: `${key} must be a string of at most 500 characters` });
        return;
      }
      values[key] = value;
    }
    db.setSettings(values);
    res.json(db.getSettings());
  });

  // --- pages --------------------------------------------------------------

  api.get('/pages', async (req, res) => {
    const all = await pages.list();
    res.json(all.filter((page) => canView(page.visibility, req.user)).map(pageSummary));
  });

  api.get('/pages/:slug', async (req, res) => {
    const page = await pages.get(req.params.slug);
    if (page && canView(page.visibility, req.user)) {
      res.json({ ...pageSummary(page), html: page.html });
    } else if (page?.visibility === 'users') {
      // Members-only pages ask visitors to log in; drafts stay indistinguishable from missing.
      res.status(401).json({ error: 'Login required' });
    } else {
      res.status(404).json({ error: 'Page not found' });
    }
  });

  api.get('/pages/:slug/source', requireAdmin, async (req, res) => {
    const page = await pages.get(String(req.params.slug));
    if (!page) {
      res.status(404).json({ error: 'Page not found' });
      return;
    }
    res.json({ ...pageSummary(page), markdown: page.markdown });
  });

  api.put('/pages/:slug', requireAdmin, async (req, res) => {
    const slug = String(req.params.slug);
    if (!isValidSlug(slug)) {
      res.status(400).json({
        error: 'slug may only contain lower-case letters, digits and single hyphens',
      });
      return;
    }
    const source = parsePageBody(req.body);
    if (typeof source === 'string') {
      res.status(400).json({ error: source });
      return;
    }
    const page = await pages.save(slug, source);
    res.json({ ...pageSummary(page), html: page.html });
  });

  api.delete('/pages/:slug', requireAdmin, async (req, res) => {
    if (await pages.delete(String(req.params.slug))) res.status(204).end();
    else res.status(404).json({ error: 'Page not found' });
  });

  api.post('/preview', requireAdmin, (req, res) => {
    const markdown = (req.body as { markdown?: unknown } | undefined)?.markdown;
    if (typeof markdown !== 'string' || markdown.length > MAX_MARKDOWN_LENGTH) {
      res.status(400).json({ error: 'markdown must be a string' });
      return;
    }
    res.json({ html: renderMarkdown(markdown) });
  });

  // --- users --------------------------------------------------------------

  api.get('/users', requireAdmin, (_req, res) => {
    res.json(db.listUsers().map(publicUser));
  });

  api.patch('/users/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const role = (req.body as { role?: unknown } | undefined)?.role;
    if (role !== 'user' && role !== 'admin') {
      res.status(400).json({ error: 'role must be user or admin' });
      return;
    }
    if (id === req.user!.id && role !== 'admin') {
      // Guards against the last admin locking everyone out of administration.
      res.status(400).json({ error: 'You cannot remove your own administrator role' });
      return;
    }
    const user = db.setUserRole(id, role);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    res.json(publicUser(user));
  });

  api.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  return api;
}
