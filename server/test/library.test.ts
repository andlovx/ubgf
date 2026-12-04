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

const ADMIN = 'admin@example.com';
const USER = 'user@example.com';

describe('the library', () => {
  let dir: string;
  let db: Db;
  let app: Express;

  async function agentFor(email?: string) {
    const agent = request.agent(app);
    if (email) await agent.post('/auth/dev').send({ email }).expect(200);
    return agent;
  }

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ubgf-library-'));
    const config = new Config({ DEV_LOGIN: '1', PAGES_DIR: path.join(dir, 'pages') });
    db = new Db(':memory:', config.superUsers);
    db.createUser({ email: ADMIN, name: 'Admin', role: 'admin' });
    db.createUser({ email: USER, name: 'Ulla User', role: 'user' });
    app = new App(
      config,
      db,
      new PageStore(path.join(dir, 'pages')),
      new ImageStore(path.join(dir, 'images')),
      new ResultsStore(path.join(dir, 'results')),
      new LoginThrottle({ baseDelayMs: 0 }),
    ).express;
  });

  afterEach(async () => {
    db.close();
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('is for administrators only', async () => {
    await (await agentFor()).get('/api/library').expect(401);
    const user = await agentFor(USER);
    await user.get('/api/library').expect(403);
    await user.post('/api/library/books').send({ title: 'X' }).expect(403);
  });

  it('adds, changes and removes books', async () => {
    const admin = await agentFor(ADMIN);
    const created = await admin
      .post('/api/library/books')
      .send({
        title: ' Pure Strategy ',
        author: 'Marc Brockman Olsen',
        owner: 'UBGF',
        price: '461',
      })
      .expect(201);
    expect(created.body).toMatchObject({
      title: 'Pure Strategy',
      kind: 'Bok',
      missing: false,
      loan: null,
    });
    await admin.post('/api/library/books').send({ author: 'Ingen titel' }).expect(400);

    const id = created.body.id;
    await admin
      .put(`/api/library/books/${id}`)
      .send({ ...created.body, missing: true, note: 'Borttappad' })
      .expect(200);
    const all = await admin.get('/api/library').expect(200);
    expect(all.body.books).toEqual([
      expect.objectContaining({ id, missing: true, note: 'Borttappad' }),
    ]);

    await admin.delete(`/api/library/books/${id}`).expect(204);
    await admin.delete(`/api/library/books/${id}`).expect(404);
  });

  it('lends a book to one borrower at a time, and takes it back', async () => {
    const admin = await agentFor(ADMIN);
    const { body: book } = await admin
      .post('/api/library/books')
      .send({ title: 'Boot Camp' })
      .expect(201);
    const user = db.getUserByEmail(USER)!;

    const lent = await admin
      .post(`/api/library/books/${book.id}/loan`)
      .send({
        borrowerName: 'Ulla User',
        userId: user.id,
        lentOn: '2026-12-04',
        dueOn: '2026-12-31',
      })
      .expect(201);
    expect(lent.body.loan).toMatchObject({
      borrowerName: 'Ulla User',
      userId: user.id,
      dueOn: '2026-12-31',
    });
    await admin
      .post(`/api/library/books/${book.id}/loan`)
      .send({ borrowerName: 'Någon annan', lentOn: '2026-12-05' })
      .expect(409);
    await admin
      .post(`/api/library/books/${book.id}/loan`)
      .send({ borrowerName: 'X', lentOn: '4 dec' })
      .expect(400);

    // Anyone may see that the book is out, but not who has it.
    const catalogue = await (await agentFor()).get('/api/library/catalogue').expect(200);
    expect(catalogue.body).toEqual([
      { title: 'Boot Camp', author: '', owner: '', kind: 'Bok', status: 'out' },
    ]);
    expect(JSON.stringify(catalogue.body)).not.toContain('Ulla');

    const back = await admin
      .post(`/api/library/books/${book.id}/return`)
      .send({ date: '2026-12-20' })
      .expect(200);
    expect(back.body.loan).toBeNull();
    await admin.post(`/api/library/books/${book.id}/return`).send({}).expect(409);

    // Lent again after being returned; removing the borrower's account keeps the loan.
    await admin
      .post(`/api/library/books/${book.id}/loan`)
      .send({ borrowerName: 'Ulla User', userId: user.id, lentOn: '2026-12-21' })
      .expect(201);
    db.deleteUser(user.id);
    const all = await admin.get('/api/library').expect(200);
    expect(all.body.books[0].loan).toMatchObject({ borrowerName: 'Ulla User', userId: null });
  });

  it('does not lend a missing book', async () => {
    const admin = await agentFor(ADMIN);
    const { body: book } = await admin
      .post('/api/library/books')
      .send({ title: 'New Ideas', missing: true })
      .expect(201);
    await admin
      .post(`/api/library/books/${book.id}/loan`)
      .send({ borrowerName: 'A', lentOn: '2026-12-04' })
      .expect(409);
  });

  it('keeps a list of books to buy', async () => {
    const admin = await agentFor(ADMIN);
    const { body: wish } = await admin
      .post('/api/library/wishes')
      .send({
        title: 'Opening Concepts',
        author: 'Michihito Kageyama',
        link: 'https://www.bokus.com/bok/9781979006408',
      })
      .expect(201);
    await admin.post('/api/library/wishes').send({ title: 'X', link: 'bokus' }).expect(400);
    expect((await admin.get('/api/library').expect(200)).body.wishes).toEqual([wish]);
    await admin.delete(`/api/library/wishes/${wish.id}`).expect(204);
  });
});
