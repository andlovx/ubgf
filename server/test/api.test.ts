import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { Db } from '../src/db.js';
import { PageStore } from '../src/pages.js';

const ADMIN = 'admin@example.com';

describe('API permissions', () => {
  let dir: string;
  let db: Db;
  let app: ReturnType<typeof createApp>;

  async function agentFor(email?: string) {
    const agent = request.agent(app);
    if (email) await agent.post('/auth/dev').send({ email }).expect(200);
    return agent;
  }

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ubgf-api-'));
    const config = loadConfig({ DEV_LOGIN: '1', ADMIN_EMAILS: ADMIN, PAGES_DIR: dir });
    db = new Db(':memory:');
    const pages = new PageStore(dir);
    await pages.save('index', { title: 'Home', visibility: 'public', markdown: '# Welcome' });
    await pages.save('members', { title: 'Members', visibility: 'users', markdown: 'm' });
    await pages.save('draft', { title: 'Draft', visibility: 'admins', markdown: 'd' });
    app = createApp(config, db, pages);
  });

  afterEach(async () => {
    db.close();
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('lets anonymous visitors browse public pages only', async () => {
    const anon = await agentFor();

    const list = await anon.get('/api/pages').expect(200);
    expect(list.body.map((page: { slug: string }) => page.slug)).toEqual(['index']);

    const page = await anon.get('/api/pages/index').expect(200);
    expect(page.body.html).toContain('Welcome');

    await anon.get('/api/pages/members').expect(401);
    await anon.get('/api/pages/draft').expect(404);
    await anon.get('/api/pages/index/source').expect(401);
    expect((await anon.get('/api/me').expect(200)).body.user).toBeNull();
  });

  it('lets ordinary users read member pages but not edit', async () => {
    const user = await agentFor('user@example.com');

    expect((await user.get('/api/me')).body.user.role).toBe('user');
    await user.get('/api/pages/members').expect(200);
    await user.get('/api/pages/draft').expect(404);

    const body = { title: 'Hacked', visibility: 'public', markdown: 'x' };
    await user.put('/api/pages/index').send(body).expect(403);
    await user.delete('/api/pages/index').expect(403);
    await user.put('/api/settings').send({ site_title: 'x' }).expect(403);
    await user.get('/api/users').expect(403);
    await user.post('/api/preview').send({ markdown: 'x' }).expect(403);
  });

  it('lets administrators edit pages and settings', async () => {
    const admin = await agentFor(ADMIN);
    expect((await admin.get('/api/me')).body.user.role).toBe('admin');

    await admin.get('/api/pages/draft').expect(200);
    const saved = await admin
      .put('/api/pages/news')
      .send({ title: 'News', visibility: 'public', markdown: '**new**' })
      .expect(200);
    expect(saved.body.html).toContain('<strong>new</strong>');
    expect((await admin.get('/api/pages/news/source')).body.markdown).toBe('**new**');

    await admin.put('/api/pages/Bad_Slug').send(saved.body).expect(400);
    await admin.put('/api/pages/news').send({ title: '', markdown: '' }).expect(400);

    const settings = await admin.put('/api/settings').send({ site_title: 'My site' }).expect(200);
    expect(settings.body.site_title).toBe('My site');
    await admin.put('/api/settings').send({ nope: 'x' }).expect(400);

    await admin.delete('/api/pages/news').expect(204);
    await admin.get('/api/pages/news').expect(404);
  });

  it('lets administrators change roles, effective immediately', async () => {
    const admin = await agentFor(ADMIN);
    const user = await agentFor('user@example.com');
    const userId = (await user.get('/api/me')).body.user.id as number;
    const adminId = (await admin.get('/api/me')).body.user.id as number;

    await admin.patch(`/api/users/${userId}`).send({ role: 'admin' }).expect(200);
    await user.get('/api/users').expect(200);

    await admin.patch(`/api/users/${userId}`).send({ role: 'user' }).expect(200);
    await user.get('/api/users').expect(403);

    await admin.patch(`/api/users/${adminId}`).send({ role: 'user' }).expect(400);
  });

  it('ends the session on logout', async () => {
    const user = await agentFor('user@example.com');
    await user.post('/auth/logout').expect(204);
    expect((await user.get('/api/me')).body.user).toBeNull();
  });

  it('refuses dev login in production', () => {
    const config = loadConfig({ NODE_ENV: 'production', DEV_LOGIN: '1', SESSION_SECRET: 's' });
    expect(config.devLogin).toBe(false);
  });
});
