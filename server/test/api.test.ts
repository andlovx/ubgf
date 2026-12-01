import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Express } from 'express';
import { App } from '../src/App.js';
import { Config } from '../src/Config.js';
import { Db } from '../src/Db.js';
import { ImageStore } from '../src/ImageStore.js';
import { PageStore } from '../src/PageStore.js';

const ROOT = 'root@example.com';
const ADMIN = 'admin@example.com';
const USER = 'user@example.com';

describe('API permissions', () => {
  let dir: string;
  let db: Db;
  let app: Express;

  async function agentFor(email?: string) {
    const agent = request.agent(app);
    if (email) await agent.post('/auth/dev').send({ email }).expect(200);
    return agent;
  }

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ubgf-api-'));
    const config = new Config({
      DEV_LOGIN: '1',
      SUPER_USERS: `Rut Root <${ROOT}>`,
      PAGES_DIR: dir,
    });
    db = new Db(':memory:', config.superUsers);
    db.createUser({ email: ADMIN, name: 'Admin', role: 'admin' });
    db.createUser({ email: USER, name: 'User', role: 'user' });
    const pages = new PageStore(dir);
    await pages.save('index', { title: 'Home', visibility: 'public', markdown: '# Welcome' });
    await pages.save('members', { title: 'Members', visibility: 'users', markdown: 'm' });
    await pages.save('draft', { title: 'Draft', visibility: 'admins', markdown: 'd' });
    app = new App(config, db, pages, new ImageStore(path.join(dir, 'images'))).express;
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
    await anon.get('/api/page-sources/index').expect(401);
    expect((await anon.get('/api/me').expect(200)).body.user).toBeNull();
  });

  it('lets ordinary users read member pages but not edit', async () => {
    const user = await agentFor(USER);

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
    expect((await admin.get('/api/page-sources/news')).body.markdown).toBe('**new**');

    // A page in a sub directory.
    const nested = { title: 'Spring', visibility: 'users', markdown: 'nested' };
    await admin.put('/api/pages/archive/spring-2026').send(nested).expect(200);
    expect((await admin.get('/api/pages/archive/spring-2026').expect(200)).body.slug).toBe('archive/spring-2026');
    expect((await admin.get('/api/page-sources/archive/spring-2026')).body.markdown).toBe('nested');
    const slugs = (await admin.get('/api/pages')).body.map((page: { slug: string }) => page.slug);
    expect(slugs).toContain('archive/spring-2026');
    await request(app).get('/api/pages/archive/spring-2026').expect(401);
    await admin.put('/api/pages/a/b/c').send(nested).expect(400);
    await admin.put('/api/pages/archive/..').send(nested).expect(400);
    await admin.delete('/api/pages/archive/spring-2026').expect(204);

    await admin.put('/api/pages/Bad_Slug').send(saved.body).expect(400);
    await admin.put('/api/pages/news').send({ title: '', markdown: '' }).expect(400);

    const settings = await admin.put('/api/settings').send({ site_title: 'My site' }).expect(200);
    expect(settings.body.site_title).toBe('My site');
    await admin.put('/api/settings').send({ nope: 'x' }).expect(400);

    await admin.delete('/api/pages/news').expect(204);
    await admin.get('/api/pages/news').expect(404);
  });

  it('only lets known users log in', async () => {
    const stranger = request.agent(app);
    await stranger.post('/auth/dev').send({ email: 'stranger@example.com' }).expect(403);
    expect((await stranger.get('/api/me')).body.user).toBeNull();
  });

  it('takes the root users from SUPER_USERS', async () => {
    const root = await agentFor(ROOT);
    const me = (await root.get('/api/me')).body.user;
    expect(me).toMatchObject({ role: 'root', name: 'Rut Root', email: ROOT });
    await root.get('/api/pages/draft').expect(200);
    await root.put('/api/settings').send({ site_title: 'x' }).expect(200);
  });

  it('lets root manage users and administrators', async () => {
    const root = await agentFor(ROOT);

    const created = await root
      .post('/api/users')
      .send({ email: 'New@Example.com', name: 'New', role: 'admin' })
      .expect(201);
    expect(created.body).toMatchObject({ email: 'new@example.com', role: 'admin' });
    const id = created.body.id as number;
    await (await agentFor('new@example.com')).get('/api/users').expect(200);

    await root.post('/api/users').send({ email: ADMIN, name: 'Dup', role: 'user' }).expect(409);
    await root.post('/api/users').send({ email: ROOT, name: 'Dup', role: 'user' }).expect(409);
    await root.post('/api/users').send({ email: 'bad', name: 'Bad', role: 'user' }).expect(400);
    await root.post('/api/users').send({ email: 'r@example.com', name: 'R', role: 'root' }).expect(400);

    const edited = await root.patch(`/api/users/${id}`).send({ name: 'Renamed', role: 'user' });
    expect(edited.body).toMatchObject({ name: 'Renamed', role: 'user', email: 'new@example.com' });
    await root.patch(`/api/users/${id}`).send({ email: ADMIN }).expect(409);

    await root.delete(`/api/users/${id}`).expect(204);
    await root.delete(`/api/users/${id}`).expect(404);

    const rootId = (await root.get('/api/me')).body.user.id as number;
    await root.patch(`/api/users/${rootId}`).send({ role: 'user' }).expect(403);
    await root.delete(`/api/users/${rootId}`).expect(403);
  });

  it('lets administrators manage users but not administrators', async () => {
    const admin = await agentFor(ADMIN);
    const adminId = (await admin.get('/api/me')).body.user.id as number;
    const userId = db.getUserByEmail(USER)!.id;

    const created = await admin
      .post('/api/users')
      .send({ email: 'member@example.com', name: 'Member', role: 'user' })
      .expect(201);
    await admin.post('/api/users').send({ email: 'a@example.com', name: 'A', role: 'admin' }).expect(400);
    await admin.patch(`/api/users/${userId}`).send({ name: 'Edited' }).expect(200);
    await admin.patch(`/api/users/${userId}`).send({ role: 'admin' }).expect(400);
    await admin.patch(`/api/users/${adminId}`).send({ name: 'Me' }).expect(403);
    await admin.delete(`/api/users/${adminId}`).expect(403);
    await admin.delete(`/api/users/${created.body.id as number}`).expect(204);
  });

  it('applies role changes and removals immediately', async () => {
    const root = await agentFor(ROOT);
    const user = await agentFor(USER);
    const userId = db.getUserByEmail(USER)!.id;

    await root.patch(`/api/users/${userId}`).send({ role: 'admin' }).expect(200);
    await user.get('/api/users').expect(200);
    await root.patch(`/api/users/${userId}`).send({ role: 'user' }).expect(200);
    await user.get('/api/users').expect(403);

    await root.delete(`/api/users/${userId}`).expect(204);
    expect((await user.get('/api/me')).body.user).toBeNull();
    await user.post('/auth/dev').send({ email: USER }).expect(403);
  });

  it('lets administrators upload, list and delete images', async () => {
    const admin = await agentFor(ADMIN);
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
    const upload = (agent: typeof admin, name: string, data: Buffer) =>
      agent.post(`/api/images?name=${encodeURIComponent(name)}`).type('image/png').send(data);

    const first = await upload(admin, 'Säsongens Turnering!.PNG', png).expect(201);
    expect(first.body).toMatchObject({ name: 'sasongens-turnering.png', url: '/media/sasongens-turnering.png' });
    const second = await upload(admin, '../../Säsongens turnering.png', png).expect(201);
    expect(second.body.name).toBe('sasongens-turnering-2.png');

    // Public, with a type taken from the extension and sniffing switched off.
    const served = await request(app).get(first.body.url as string).expect(200);
    expect(served.headers['content-type']).toBe('image/png');
    expect(served.headers['x-content-type-options']).toBe('nosniff');
    expect((await admin.get('/api/images').expect(200)).body).toHaveLength(2);

    await upload(admin, 'evil.png', Buffer.from('<svg onload="alert(1)"/>')).expect(400);
    await upload(admin, 'huge.png', Buffer.concat([png, Buffer.alloc(ImageStore.MAX_BYTES)])).expect(413);

    await admin.delete('/api/images/sasongens-turnering.png').expect(204);
    await admin.delete('/api/images/sasongens-turnering.png').expect(404);
    await admin.delete('/api/images/..%2F..%2Fpackage.json').expect(404);
    await request(app).get(first.body.url as string).expect(404);

    const user = await agentFor(USER);
    await upload(user, 'x.png', png).expect(403);
    await user.get('/api/images').expect(403);
    await upload(request.agent(app), 'x.png', png).expect(401);
  });

  it('ends the session on logout', async () => {
    const user = await agentFor(USER);
    await user.post('/auth/logout').expect(204);
    expect((await user.get('/api/me')).body.user).toBeNull();
  });

  it('reads SUPER_USERS as a list of names and email addresses', () => {
    const parse = (value: string) => new Config({ SUPER_USERS: value }).superUsers;
    expect(parse('Anders <Anders@Gmail.com>')).toEqual([{ name: 'Anders', email: 'anders@gmail.com' }]);
    expect(parse('Anna A <anna@example.com>, "Berg, Bo" <bo@example.com>,cia@example.com')).toEqual([
      { name: 'Anna A', email: 'anna@example.com' },
      { name: 'Berg, Bo', email: 'bo@example.com' },
      { name: 'cia@example.com', email: 'cia@example.com' },
    ]);
    expect(parse('')).toEqual([]);
    expect(() => parse('Anna Andersson')).toThrow(/SUPER_USERS/);
  });

  it('refuses dev login in production', () => {
    const config = new Config({ NODE_ENV: 'production', DEV_LOGIN: '1', SESSION_SECRET: 's' });
    expect(config.devLogin).toBe(false);
  });
});
