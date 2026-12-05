import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Express } from 'express';
import { App } from '../src/App.js';
import { Config } from '../src/Config.js';
import { Db } from '../src/Db.js';
import { ImageStore } from '../src/ImageStore.js';
import { LoginThrottle } from '../src/LoginThrottle.js';
import { PageStore } from '../src/PageStore.js';
import { ResultsStore } from '../src/ResultsStore.js';
import type { Tournament } from '../src/resultsTypes.js';

const ADMIN = 'admin@example.com';
const USER = 'user@example.com';

/** Anna beats Bo in the final of a tournament played today, so both count as active. */
const TODAY = new Date().toISOString().slice(0, 10);
const cup = (loser = 'Cia'): Tournament => ({
  name: 'UBGF torsdagsturnering HT #1',
  poangjakt: true,
  rounds: [
    {
      round: 1,
      length: 5,
      matches: [
        { p1: 'Anna', p2: loser },
        { p1: 'Bo', p2: 'Bye' },
      ],
    },
    { round: 2, length: 7, matches: [{ p1: 'Anna', p2: 'Bo' }], winner: 'Anna' },
  ],
});

describe('the results administration', () => {
  let dir: string;
  let db: Db;
  let app: Express;
  let pages: PageStore;
  let store: ResultsStore;

  async function agentFor(email?: string) {
    const agent = request.agent(app);
    if (email) await agent.post('/auth/dev').send({ email }).expect(200);
    return agent;
  }

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ubgf-results-'));
    const config = new Config({ DEV_LOGIN: '1', PAGES_DIR: path.join(dir, 'pages') });
    db = new Db(':memory:', config.superUsers);
    db.createUser({ email: ADMIN, name: 'Admin', role: 'admin' });
    db.createUser({ email: USER, name: 'User', role: 'user' });
    pages = new PageStore(path.join(dir, 'pages'));
    store = new ResultsStore(path.join(dir, 'results'));
    await store.savePlayers([
      { name: 'Anna Andersson', alias: 'Anna', startRating: 1500, sbgf: 1 },
      { name: 'Bo', startRating: 1600, sbgf: 2 },
      { name: 'Cia', startRating: 1500 },
    ]);
    const year = Number(TODAY.slice(0, 4));
    await store.saveSeasons([{ year, term: 'var', start: `${year}-01-01`, end: `${year}-12-31` }]);
    const throttle = new LoginThrottle({ baseDelayMs: 0 });
    app = new App(config, db, pages, new ImageStore(path.join(dir, 'images')), store, throttle)
      .express;
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    db.close();
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('is for administrators only', async () => {
    const anon = await agentFor();
    const user = await agentFor(USER);
    for (const url of [
      '/api/results/tournaments',
      '/api/results/players',
      '/api/results/status',
      '/api/results/diagram',
    ]) {
      await anon.get(url).expect(401);
      await user.get(url).expect(403);
    }
    await user.post('/api/results/rebuild').expect(403);
    await user
      .post('/api/results/tournaments')
      .send({ date: TODAY, time: '18:30', tournament: cup() })
      .expect(403);
  });

  it('previews and saves the rating diagram', async () => {
    const admin = await agentFor(ADMIN);
    await admin
      .post('/api/results/tournaments')
      .send({ date: TODAY, time: '18:30', tournament: cup() })
      .expect(201);
    const settings = {
      startYear: Number(TODAY.slice(0, 4)),
      players: [
        { name: 'Anna Andersson', color: [239, 83, 80] },
        { name: 'Bo', color: [30, 136, 229] },
      ],
    };

    const preview = await admin.post('/api/results/diagram/preview').send(settings).expect(200);
    expect(preview.body.diagram.players[0]).toMatchObject({ name: 'Anna', color: [239, 83, 80] });
    expect(preview.body.diagram.players[1]).toMatchObject({ name: 'Bo' });
    expect(preview.body.diagram.periods.length).toBe(1);
    // A preview stores nothing.
    expect((await admin.get('/api/results/diagram').expect(200)).body.players).toEqual([]);

    const saved = await admin.put('/api/results/diagram').send(settings).expect(200);
    expect(saved.body.status.ok).toBe(true);
    expect((await admin.get('/api/results/diagram').expect(200)).body).toEqual(settings);
    expect((await pages.get('rankinglista/diagram'))?.markdown).toContain('"color":"#ef5350"');
  });

  it('refuses diagram settings with an unknown player or a bad colour', async () => {
    const admin = await agentFor(ADMIN);
    const base = { startYear: 2022, players: [] };
    const unknown = await admin
      .put('/api/results/diagram')
      .send({ ...base, players: [{ name: 'Okänd', color: [1, 2, 3] }] })
      .expect(400);
    expect(unknown.body.error).toBe('Okänd finns inte bland spelarna');
    await admin
      .put('/api/results/diagram')
      .send({ ...base, players: [{ name: 'Bo', color: [300, 0, 0] }] })
      .expect(400);
    await admin
      .post('/api/results/diagram/preview')
      .send({ ...base, startYear: 'nu' })
      .expect(400);
  });

  it('saves a tournament and writes the pages', async () => {
    const admin = await agentFor(ADMIN);
    const created = await admin
      .post('/api/results/tournaments')
      .send({ date: TODAY, time: '18:30', tournament: cup() })
      .expect(201);
    const id = `${TODAY}-1830-torsdagsturnering`;
    expect(created.body.id).toBe(id);
    expect(created.body.status).toMatchObject({ ok: true, tournaments: 1, errors: [] });

    const ranking = await pages.get('rankinglista');
    expect(ranking?.markdown).toContain(`per ${TODAY}`);
    expect(ranking?.markdown).toContain('<tr><td align="center">1</td><td>Bo</td>');
    const page = await pages.get(`turneringar/${TODAY.slice(0, 4)}-${id}`);
    expect(page?.html).toContain('bracket-champion');
    expect((await pages.get('poangjakten'))?.markdown).toContain(
      '<td class="green">Anna</td><td><strong>7</strong></td>',
    );

    const list = await admin.get('/api/results/tournaments').expect(200);
    expect(list.body.tournaments).toEqual([
      expect.objectContaining({ id, players: 3, winner: 'Anna Andersson', monrad: false }),
    ]);
    await admin
      .post('/api/results/tournaments')
      .send({ date: TODAY, time: '18:30', tournament: cup() })
      .expect(409);
  });

  it('refuses a tournament the results cannot be computed from', async () => {
    const admin = await agentFor(ADMIN);
    const unknown = await admin
      .post('/api/results/tournaments')
      .send({ date: TODAY, time: '18:30', tournament: cup('Dan') })
      .expect(400);
    expect(unknown.body.error).toMatch(/Dan.*spelarlistan/);
    await admin
      .post('/api/results/tournaments')
      .send({ date: 'i dag', time: '18:30', tournament: cup() })
      .expect(400);
    expect(await store.tournamentIds()).toEqual([]);
  });

  it('moves a tournament to a new date and removes it', async () => {
    const admin = await agentFor(ADMIN);
    const id = `${TODAY}-1830-torsdagsturnering`;
    await admin
      .post('/api/results/tournaments')
      .send({ date: TODAY, time: '18:30', tournament: cup() })
      .expect(201);
    const moved = await admin
      .put(`/api/results/tournaments/${id}`)
      .send({ date: TODAY, time: '19:00', tournament: cup() })
      .expect(200);
    expect(moved.body.id).toBe(`${TODAY}-1900-torsdagsturnering`);
    expect(await store.tournamentIds()).toEqual([moved.body.id]);
    expect(await pages.get(`turneringar/${TODAY.slice(0, 4)}-${id}`)).toBeUndefined();

    await admin.delete(`/api/results/tournaments/${moved.body.id}`).expect(200);
    expect(await store.tournamentIds()).toEqual([]);
    await admin.delete(`/api/results/tournaments/${moved.body.id}`).expect(404);
  });

  it('follows a renamed player through the tournaments', async () => {
    const admin = await agentFor(ADMIN);
    await admin
      .post('/api/results/tournaments')
      .send({ date: TODAY, time: '18:30', tournament: cup() })
      .expect(201);
    await admin
      .put('/api/results/players/Bo')
      .send({ name: 'Bo Ek', startRating: 1600, sbgf: 2 })
      .expect(200);
    const stored = await store.tournament(`${TODAY}-1830-torsdagsturnering`);
    expect(stored?.rounds[1]?.matches[0]).toMatchObject({ p1: 'Anna', p2: 'Bo Ek' });

    const players = await admin.get('/api/results/players').expect(200);
    expect(players.body.find((p: { name: string }) => p.name === 'Bo Ek')).toMatchObject({
      active: true,
      lastMatch: TODAY,
    });
    await admin
      .post('/api/results/players')
      .send({ name: 'Dan', alias: 'Anna', startRating: 1500 })
      .expect(409);
    await admin.delete(`/api/results/players/${encodeURIComponent('Bo Ek')}`).expect(409);
    await admin.post('/api/results/players').send({ name: 'Dan', startRating: 1500 }).expect(201);
    await admin.delete('/api/results/players/Dan').expect(200);
  });

  it('turns a tournament from SBGF into a draft', async () => {
    const row = (round: number, win: [number, string], lose: [number, string]) => ({
      mat_date: '2026-12-03 19:00:00',
      tou_descr: 'UBGF torsdagsturnering HT #15',
      mat_length: 7,
      mat_row: round,
      player_id_win: win[0],
      player_name_win: win[1],
      player_id_lose: lose[0],
      player_name_lose: lose[1],
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: URL) =>
        Response.json(
          url.pathname.endsWith('/104238')
            ? // The latest round first, as SBGF answers.
              [
                row(2, [1, 'Anna A'], [77, 'Ny Spelare']),
                row(1, [77, 'Ny Spelare'], [11100, 'Bye']),
                row(1, [1, 'Anna A'], [2, 'Bo']),
              ]
            : [
                {
                  tou_id: 104238,
                  tou_date: '2026-12-03',
                  tou_descr: 'UBGF torsdagsturnering HT #15',
                },
              ],
        ),
      ),
    );
    const admin = await agentFor(ADMIN);
    const draft = await admin.get('/api/results/sbgf/104238').expect(200);
    expect(draft.body).toMatchObject({
      date: '2026-12-03',
      time: '19:00',
      unknownPlayers: [{ name: 'Ny Spelare', sbgf: 77 }],
    });
    expect(draft.body.tournament).toMatchObject({ poangjakt: true, sbgfId: 104238 });
    expect(draft.body.tournament.rounds).toEqual([
      {
        round: 1,
        length: 7,
        matches: [
          { p1: 'Anna Andersson', p2: 'Bo', s1: 1, s2: 2 },
          { p1: 'Ny Spelare', p2: 'Bye', s1: 77, s2: 11100 },
        ],
      },
      {
        round: 2,
        length: 7,
        matches: [{ p1: 'Anna Andersson', p2: 'Ny Spelare', s1: 1, s2: 77 }],
        winner: 'Anna Andersson',
      },
    ]);
  });

  it('lists what SBGF has registered lately and is not fetched yet', async () => {
    const day = (back: number): string => {
      const date = new Date();
      date.setDate(date.getDate() - back);
      const pad = (value: number): string => String(value).padStart(2, '0');
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    };
    const registered = [
      { tou_id: 11, tou_date: day(0), tou_descr: 'UBGF Torsdagsturnering HT #2' },
      { tou_id: 12, tou_date: day(0), tou_descr: 'Stockholmserien Div. 1' },
      { tou_id: 13, tou_date: day(2), tou_descr: 'UBGF Adventsrullen' },
      // Already here: one by its SBGF number, one (imported, without a number) by date and name.
      { tou_id: 14, tou_date: day(1), tou_descr: 'UBGF torsdagsturnering HT #1' },
      { tou_id: 15, tou_date: day(3), tou_descr: 'ubgf  klubbmästerskap' },
      { tou_id: 16, tou_date: day(9), tou_descr: 'UBGF för länge sedan' },
    ];
    const asked: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: URL) => {
        const date = url.searchParams.get('search')!;
        asked.push(date);
        return Response.json(registered.filter((row) => row.tou_date === date));
      }),
    );
    await store.saveTournament(`${day(1)}-1830-torsdagsturnering`, { ...cup(), sbgfId: 14 });
    await store.saveTournament(`${day(3)}-1830-klubbmasterskap`, {
      ...cup(),
      name: 'UBGF Klubbmästerskap',
    });

    const admin = await agentFor(ADMIN);
    const found = await admin.get('/api/results/sbgf?days=7').expect(200);
    expect(asked).toHaveLength(8);
    expect(found.body.alreadyFetched).toBe(2);
    expect(found.body.tournaments).toEqual([
      { id: 12, date: day(0), name: 'Stockholmserien Div. 1', club: false, poangjakt: false },
      { id: 11, date: day(0), name: 'UBGF Torsdagsturnering HT #2', club: true, poangjakt: true },
      { id: 13, date: day(2), name: 'UBGF Adventsrullen', club: true, poangjakt: false },
    ]);
    for (const days of ['0', '61', 'sju', '']) {
      await admin.get(`/api/results/sbgf?days=${days}`).expect(400);
    }
  });

  it('rebuilds on request and keeps the pages when the files hold an error', async () => {
    const admin = await agentFor(ADMIN);
    await admin
      .post('/api/results/tournaments')
      .send({ date: TODAY, time: '18:30', tournament: cup() })
      .expect(201);
    const again = await admin.post('/api/results/rebuild').expect(200);
    expect(again.body).toMatchObject({ ok: true, pagesWritten: 0 });

    // A file changed by hand, outside the administration.
    await store.saveTournament(`${TODAY}-1830-torsdagsturnering`, cup('Dan'));
    const failed = await admin.post('/api/results/rebuild').expect(200);
    expect(failed.body).toMatchObject({ ok: false, pagesWritten: 0 });
    expect(failed.body.errors[0]).toMatch(/Dan/);
    expect((await pages.get('rankinglista'))?.markdown).toContain('Bo');
    expect((await admin.get('/api/results/status').expect(200)).body).toMatchObject({ ok: false });
  });
});
