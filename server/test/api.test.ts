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
import { LoginThrottle } from '../src/LoginThrottle.js';
import { PageStore } from '../src/PageStore.js';
import { ResultsStore } from '../src/ResultsStore.js';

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
    // No pause before answering a password check, or the tests would take seconds each.
    const throttle = new LoginThrottle({ baseDelayMs: 0 });
    app = new App(
      config,
      db,
      pages,
      new ImageStore(path.join(dir, 'images')),
      new ResultsStore(path.join(dir, 'results')),
      throttle,
    ).express;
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
    expect((await admin.get('/api/pages/archive/spring-2026').expect(200)).body.slug).toBe(
      'archive/spring-2026',
    );
    expect((await admin.get('/api/page-sources/archive/spring-2026')).body.markdown).toBe('nested');
    const slugs = (await admin.get('/api/pages')).body.map((page: { slug: string }) => page.slug);
    expect(slugs).toContain('archive/spring-2026');
    await request(app).get('/api/pages/archive/spring-2026').expect(401);
    await admin.put('/api/pages/a/b/c').send(nested).expect(400);
    await admin.put('/api/pages/archive/..').send(nested).expect(400);
    await admin.delete('/api/pages/archive/spring-2026').expect(204);

    // A page that sends its visitors to another site.
    const away = {
      title: 'Away',
      visibility: 'public',
      markdown: '',
      redirect: 'https://example.org/x',
    };
    await admin.put('/api/pages/away').send(away).expect(200);
    const listed = (await request(app).get('/api/pages')).body.find(
      (page: { slug: string }) => page.slug === 'away',
    );
    expect(listed.redirect).toBe('https://example.org/x');
    expect((await admin.get('/api/page-sources/away')).body.redirect).toBe('https://example.org/x');
    await admin
      .put('/api/pages/away')
      .send({ ...away, redirect: 'javascript:alert(1)' })
      .expect(400);
    await admin
      .put('/api/pages/away')
      .send({ ...away, redirect: '' })
      .expect(200);
    expect((await admin.get('/api/pages/away')).body.redirect).toBeUndefined();
    await admin.delete('/api/pages/away').expect(204);

    await admin.put('/api/pages/Bad_Slug').send(saved.body).expect(400);
    await admin.put('/api/pages/news').send({ title: '', markdown: '' }).expect(400);

    const settings = await admin.put('/api/settings').send({ site_title: 'My site' }).expect(200);
    expect(settings.body.site_title).toBe('My site');
    expect(settings.body.snow_enabled).toBe('0');
    const snow = await admin.put('/api/settings').send({ snow_enabled: '1' }).expect(200);
    expect(snow.body.snow_enabled).toBe('1');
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
    await root
      .post('/api/users')
      .send({ email: 'r@example.com', name: 'R', role: 'root' })
      .expect(400);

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
    await admin
      .post('/api/users')
      .send({ email: 'a@example.com', name: 'A', role: 'admin' })
      .expect(400);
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
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(32),
    ]);
    const upload = (agent: typeof admin, name: string, data: Buffer) =>
      agent
        .post(`/api/images?name=${encodeURIComponent(name)}`)
        .type('image/png')
        .send(data);

    const first = await upload(admin, 'Säsongens Turnering!.PNG', png).expect(201);
    expect(first.body).toMatchObject({
      name: 'sasongens-turnering.png',
      url: '/media/sasongens-turnering.png',
    });
    const second = await upload(admin, '../../Säsongens turnering.png', png).expect(201);
    expect(second.body.name).toBe('sasongens-turnering-2.png');

    // Public, with a type taken from the extension and sniffing switched off.
    const served = await request(app)
      .get(first.body.url as string)
      .expect(200);
    expect(served.headers['content-type']).toBe('image/png');
    expect(served.headers['x-content-type-options']).toBe('nosniff');
    expect((await admin.get('/api/images').expect(200)).body).toHaveLength(2);

    await upload(admin, 'evil.png', Buffer.from('<svg onload="alert(1)"/>')).expect(400);
    await upload(
      admin,
      'huge.png',
      Buffer.concat([png, Buffer.alloc(ImageStore.MAX_BYTES)]),
    ).expect(413);

    await admin.delete('/api/images/sasongens-turnering.png').expect(204);
    await admin.delete('/api/images/sasongens-turnering.png').expect(404);
    await admin.delete('/api/images/..%2F..%2Fpackage.json').expect(404);
    await request(app)
      .get(first.body.url as string)
      .expect(404);

    const user = await agentFor(USER);
    await upload(user, 'x.png', png).expect(403);
    await user.get('/api/images').expect(403);
    await upload(request.agent(app), 'x.png', png).expect(401);
  });

  describe('passwords', () => {
    const PASSWORD = 'ett långt lösenord';
    const login = (agent: ReturnType<typeof request.agent>, email: string, password: string) =>
      agent.post('/auth/password').send({ email, password });

    async function withPassword(email: string) {
      const root = await agentFor(ROOT);
      const id = db.getUserByEmail(email)!.id;
      const set = await root.put(`/api/users/${id}/password`).send({ password: PASSWORD });
      expect(set.status).toBe(200);
      return id;
    }

    it('lets a user log in with a password an administrator set', async () => {
      await withPassword(USER);
      const agent = request.agent(app);
      await login(agent, 'User@Example.com', PASSWORD).expect(204);
      const me = (await agent.get('/api/me')).body.user;
      expect(me).toMatchObject({ email: USER, hasPassword: true });
      expect(me.lastLoginAt).not.toBeNull();
    });

    it('never sends the password hash', async () => {
      await withPassword(USER);
      const root = await agentFor(ROOT);
      const text = JSON.stringify((await root.get('/api/users')).body);
      expect(text).not.toContain('scrypt');
      expect(text).not.toContain('password_hash');
      expect(db.passwordHash(USER)).toMatch(/^scrypt\$/);
    });

    it('gives the same answer for a wrong password and an unknown address', async () => {
      await withPassword(USER);
      const wrong = await login(request.agent(app), USER, 'fel lösenord här');
      const unknown = await login(request.agent(app), 'nobody@example.com', PASSWORD);
      const none = await login(request.agent(app), ADMIN, PASSWORD);
      expect(wrong.status).toBe(401);
      expect(unknown.status).toBe(401);
      expect(none.status).toBe(401);
      expect(unknown.body).toEqual(wrong.body);
      expect(none.body).toEqual(wrong.body);
    });

    it('locks the account after five wrong passwords, even for the right one', async () => {
      await withPassword(USER);
      for (let i = 0; i < 5; i++)
        await login(request.agent(app), USER, `gissning nummer ${i}`).expect(401);
      const locked = await login(request.agent(app), USER, PASSWORD).expect(429);
      expect(Number(locked.headers['retry-after'])).toBe(30);
      expect(locked.body.error).toMatch(/Vänta 30 sekunder/);
      // Other accounts are unaffected.
      await withPassword(ADMIN);
      await login(request.agent(app), ADMIN, PASSWORD).expect(204);
    });

    it('lets users set and change their own password', async () => {
      const user = await agentFor(USER);
      await user.put('/api/me/password').send({ newPassword: 'kort' }).expect(400);
      // No password yet: logged in through another way, so no current password is asked for.
      await user.put('/api/me/password').send({ newPassword: PASSWORD }).expect(204);
      await user.put('/api/me/password').send({ newPassword: 'ett annat lösenord' }).expect(400);
      await user
        .put('/api/me/password')
        .send({ currentPassword: 'fel lösenord', newPassword: 'ett annat lösenord' })
        .expect(400);
      await user
        .put('/api/me/password')
        .send({ currentPassword: PASSWORD, newPassword: 'ett annat lösenord' })
        .expect(204);
      await login(request.agent(app), USER, PASSWORD).expect(401);
      await login(request.agent(app), USER, 'ett annat lösenord').expect(204);
      await request(app).put('/api/me/password').send({ newPassword: PASSWORD }).expect(401);
    });

    it('lets administrators set passwords only for users they manage', async () => {
      const admin = await agentFor(ADMIN);
      const userId = db.getUserByEmail(USER)!.id;
      const rootId = (await (await agentFor(ROOT)).get('/api/me')).body.user.id as number;
      const adminId = db.getUserByEmail(ADMIN)!.id;
      await admin.put(`/api/users/${userId}/password`).send({ password: PASSWORD }).expect(200);
      await admin.put(`/api/users/${adminId}/password`).send({ password: PASSWORD }).expect(403);
      await admin.put(`/api/users/${rootId}/password`).send({ password: PASSWORD }).expect(403);
      await admin.put(`/api/users/${userId}/password`).send({ password: 'kort' }).expect(400);
      const user = await agentFor(USER);
      await user.put(`/api/users/${userId}/password`).send({ password: PASSWORD }).expect(403);

      const removed = await admin.delete(`/api/users/${userId}/password`).expect(200);
      expect(removed.body.hasPassword).toBe(false);
      await login(request.agent(app), USER, PASSWORD).expect(401);
    });

    it('lets a root user from SUPER_USERS log in with a password', async () => {
      const root = await agentFor(ROOT);
      await root.put('/api/me/password').send({ newPassword: PASSWORD }).expect(204);
      const agent = request.agent(app);
      await login(agent, ROOT, PASSWORD).expect(204);
      expect((await agent.get('/api/me')).body.user).toMatchObject({
        role: 'root',
        name: 'Rut Root',
      });
    });
  });

  describe('own name and email address', () => {
    const PASSWORD = 'ett långt lösenord';

    it('lets users change their name', async () => {
      const user = await agentFor(USER);
      const changed = await user.patch('/api/me').send({ name: '  Ulla Användare ' }).expect(200);
      expect(changed.body.name).toBe('Ulla Användare');
      await user.patch('/api/me').send({ name: '' }).expect(400);
      expect((await user.get('/api/me')).body.user.name).toBe('Ulla Användare');
    });

    it('asks for the password before changing the address', async () => {
      const user = await agentFor(USER);
      // No password yet: the user could be locked out, so they must create one first.
      const none = await user.patch('/api/me').send({ email: 'ny@example.com' }).expect(400);
      expect(none.body.error).toMatch(/lösenord/);
      await user.put('/api/me/password').send({ newPassword: PASSWORD }).expect(204);

      await user
        .patch('/api/me')
        .send({ email: 'ny@example.com', currentPassword: 'fel lösenord' })
        .expect(400);
      await user
        .patch('/api/me')
        .send({ email: 'inte en adress', currentPassword: PASSWORD })
        .expect(400);
      const changed = await user
        .patch('/api/me')
        .send({ email: 'Ny@Example.com', currentPassword: PASSWORD })
        .expect(200);
      expect(changed.body.email).toBe('ny@example.com');

      // The new address and the password log in; the old address no longer does.
      await request
        .agent(app)
        .post('/auth/password')
        .send({ email: 'ny@example.com', password: PASSWORD })
        .expect(204);
      await request
        .agent(app)
        .post('/auth/password')
        .send({ email: USER, password: PASSWORD })
        .expect(401);
      // The same address again needs no password.
      await user.patch('/api/me').send({ email: 'ny@example.com', name: 'Ny' }).expect(200);
    });

    it('refuses an address that is taken or belongs to a root user', async () => {
      const user = await agentFor(USER);
      await user.put('/api/me/password').send({ newPassword: PASSWORD }).expect(204);
      for (const email of [ADMIN, ROOT]) {
        const taken = await user
          .patch('/api/me')
          .send({ email, currentPassword: PASSWORD })
          .expect(409);
        expect(taken.body.error).toBe('Den e-postadressen kan inte användas.');
      }
      expect(db.getUserByEmail(USER)).toBeDefined();
    });

    it("leaves root users' name and address to SUPER_USERS", async () => {
      const root = await agentFor(ROOT);
      await root.patch('/api/me').send({ name: 'Någon annan' }).expect(403);
      expect((await root.get('/api/me')).body.user.name).toBe('Rut Root');
    });
  });

  describe('applications for membership', () => {
    const PASSWORD = 'ett långt lösenord';
    const apply = (fields: Record<string, unknown>) =>
      request(app)
        .post('/api/signup')
        .send({ name: 'Nils Ny', email: 'nils@example.com', password: PASSWORD, ...fields });
    const login = (email: string, password: string) =>
      request.agent(app).post('/auth/password').send({ email, password });

    it('takes an application that cannot log in until it is approved', async () => {
      await apply({ note: 'Jag spelar på torsdagarna.' }).expect(202);
      const waiting = await login('nils@example.com', PASSWORD).expect(403);
      expect(waiting.body.error).toMatch(/väntar/);
      // A wrong password does not reveal that the application exists.
      const wrong = await login('nils@example.com', 'fel lösenord här').expect(401);
      expect(wrong.body.error).toBe((await login('ingen@example.com', PASSWORD)).body.error);
      await request.agent(app).post('/auth/dev').send({ email: 'nils@example.com' }).expect(403);

      const admin = await agentFor(ADMIN);
      expect((await admin.get('/api/me')).body.applications).toBe(1);
      const list = (await admin.get('/api/applications').expect(200)).body;
      expect(list).toMatchObject([
        { email: 'nils@example.com', note: 'Jag spelar på torsdagarna.', hasPassword: true },
      ]);
      const members = (await admin.get('/api/users')).body.map(
        (user: { email: string }) => user.email,
      );
      expect(members).not.toContain('nils@example.com');

      const approved = await admin.post(`/api/applications/${list[0].id}/approve`).expect(200);
      expect(approved.body).toMatchObject({ email: 'nils@example.com', role: 'user' });
      await login('nils@example.com', PASSWORD).expect(204);
      expect((await admin.get('/api/me')).body.applications).toBe(0);
      await admin.post(`/api/applications/${list[0].id}/approve`).expect(404);
    });

    it('lets administrators reject an application', async () => {
      await apply({}).expect(202);
      const admin = await agentFor(ADMIN);
      const [application] = (await admin.get('/api/applications')).body;
      await admin.delete(`/api/applications/${application.id}`).expect(204);
      expect(db.getUserByEmail('nils@example.com')).toBeUndefined();
      // The address is free again.
      await apply({}).expect(202);
      expect(db.isPending('nils@example.com')).toBe(true);
    });

    it('answers the same for an address that is taken, and changes nothing', async () => {
      const before = db.getUserByEmail(USER)!;
      for (const email of [USER, ROOT.toUpperCase()]) await apply({ email }).expect(202);
      await apply({}).expect(202);
      expect(db.getUserByEmail(USER)).toEqual(before);
      expect(db.passwordHash(USER)).toBeUndefined();
      expect(db.getUserByEmail(ROOT)).toBeUndefined();
      expect(db.listApplications().map((entry) => entry.name)).toEqual(['Nils Ny']);
    });

    it('checks what is sent, and keeps applications away from ordinary users', async () => {
      await apply({ password: 'kort' }).expect(400);
      await apply({ email: 'inte en adress' }).expect(400);
      await apply({ name: '' }).expect(400);
      await apply({ note: 'x'.repeat(1001) }).expect(400);
      expect(db.countApplications()).toBe(0);
      const user = await agentFor(USER);
      await user.get('/api/applications').expect(403);
      expect((await user.get('/api/me')).body.applications).toBeUndefined();
    });

    it('limits applications from one address', async () => {
      for (let i = 0; i < 3; i++) await apply({ email: `ny${i}@example.com` }).expect(202);
      await apply({ email: 'ny3@example.com' }).expect(429);
      expect(db.countApplications()).toBe(3);
    });

    it('can be closed under Admin', async () => {
      const admin = await agentFor(ADMIN);
      await admin.put('/api/settings').send({ signup_enabled: '0' }).expect(200);
      expect((await request(app).get('/api/me')).body.signupOpen).toBe(false);
      const closed = await apply({}).expect(403);
      expect(closed.body.error).toMatch(/inte .*just nu/);
    });

    it('does not let an administrator add a user whose application is waiting', async () => {
      await apply({}).expect(202);
      const admin = await agentFor(ADMIN);
      await admin
        .post('/api/users')
        .send({ email: 'nils@example.com', name: 'Nils', role: 'user' })
        .expect(409);
    });
  });

  it('ends the session on logout', async () => {
    const user = await agentFor(USER);
    await user.post('/auth/logout').expect(204);
    expect((await user.get('/api/me')).body.user).toBeNull();
  });

  it('reads SUPER_USERS as a list of names and email addresses', () => {
    const parse = (value: string) => new Config({ SUPER_USERS: value }).superUsers;
    expect(parse('Anders <Anders@Gmail.com>')).toEqual([
      { name: 'Anders', email: 'anders@gmail.com' },
    ]);
    expect(parse('Anna A <anna@example.com>, "Berg, Bo" <bo@example.com>,cia@example.com')).toEqual(
      [
        { name: 'Anna A', email: 'anna@example.com' },
        { name: 'Berg, Bo', email: 'bo@example.com' },
        { name: 'cia@example.com', email: 'cia@example.com' },
      ],
    );
    expect(parse('')).toEqual([]);
    expect(() => parse('Anna Andersson')).toThrow(/SUPER_USERS/);
  });

  it('refuses dev login in production', () => {
    const config = new Config({ NODE_ENV: 'production', DEV_LOGIN: '1', SESSION_SECRET: 's' });
    expect(config.devLogin).toBe(false);
  });
});
