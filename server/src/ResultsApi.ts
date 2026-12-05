import express, { Router, type RequestHandler } from 'express';
import { Auth } from './Auth.js';
import type { PageStore } from './PageStore.js';
import { PlayerList } from './PlayerList.js';
import type { RebuildStatus, ResultsBuilder } from './ResultsBuilder.js';
import { ResultsError } from './ResultsError.js';
import { ResultsStore } from './ResultsStore.js';
import type { ResultsInput, Tournament } from './resultsTypes.js';
import { SbgfClient } from './SbgfClient.js';
import { TournamentFile } from './TournamentFile.js';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^\d{2}:\d{2}$/;
/** The longest period a search with SBGF covers: each day is one request to it. */
const MAX_SBGF_DAYS = 60;

/**
 * The routes of the results administration, mounted under `/api/results`:
 * the tournaments, the players, the seasons of Poängjakten, fetching a
 * tournament from SBGF, the rating diagrams, and "Räkna om allt". All of them are for
 * administrators. Every change is checked by computing the results with it
 * before it is stored, and followed by a rebuild of the pages.
 */
export class ResultsApi {
  readonly router = Router();

  constructor(
    private readonly store: ResultsStore,
    private readonly builder: ResultsBuilder,
    private readonly pages: PageStore,
    private readonly sbgf: SbgfClient,
  ) {
    const { router } = this;
    router.use(express.json({ limit: '2mb' }));
    router.use(Auth.requireAdmin);

    router.get('/tournaments', this.listTournaments);
    router.post('/tournaments', this.createTournament);
    router.get('/tournaments/:id', this.getTournament);
    router.put('/tournaments/:id', this.putTournament);
    router.delete('/tournaments/:id', this.deleteTournament);

    router.get('/sbgf', this.searchSbgf);
    router.get('/sbgf/:id', this.getSbgfDraft);

    router.get('/players', this.listPlayers);
    router.post('/players', this.createPlayer);
    router.put('/players/:name', this.putPlayer);
    router.delete('/players/:name', this.deletePlayer);

    router.get('/seasons', this.getSeasons);
    router.put('/seasons', this.putSeasons);

    router.get('/diagram', this.getDiagram);
    router.put('/diagram', this.putDiagram);
    router.post('/diagram/preview', this.previewDiagram);

    router.get('/status', this.getStatus);
    router.post('/rebuild', this.rebuild);
  }

  // --- tournaments --------------------------------------------------------------

  private readonly listTournaments: RequestHandler = async (_req, res) => {
    const [stored, seasons, list] = await Promise.all([
      this.store.tournaments(),
      this.store.seasons(),
      this.store.players(),
    ]);
    const players = new PlayerList(list);
    res.json({
      seasons,
      tournaments: stored.reverse().map(({ id, tournament }) => {
        const first = tournament.rounds[0]?.matches ?? [];
        const winner = tournament.rounds.at(-1)?.winner;
        return {
          id,
          date: TournamentFile.date(id),
          time: TournamentFile.time(id),
          name: tournament.name,
          poangjakt: tournament.poangjakt,
          monrad: tournament.rounds.some((round) => round.winners !== undefined),
          players: first.flatMap((m) => [m.p1, m.p2]).filter((p) => p !== PlayerList.BYE).length,
          winner: winner ? players.name(winner) : null,
        };
      }),
    });
  };

  private readonly getTournament: RequestHandler = async (req, res) => {
    const id = String(req.params.id);
    const tournament = await this.store.tournament(id);
    if (!tournament) {
      res.status(404).json({ error: 'Turneringen hittades inte' });
      return;
    }
    res.json({ id, date: TournamentFile.date(id), time: TournamentFile.time(id), tournament });
  };

  private readonly createTournament: RequestHandler = async (req, res) => {
    const parsed = ResultsApi.parseTournamentBody(req.body);
    if (typeof parsed === 'string') {
      res.status(400).json({ error: parsed });
      return;
    }
    const id = TournamentFile.id(parsed.date, parsed.time, ResultsApi.stem(parsed.tournament.name));
    if (!TournamentFile.isValidId(id)) {
      res.status(400).json({ error: 'Datumet eller klockslaget är ogiltigt' });
      return;
    }
    if (await this.store.tournament(id)) {
      res
        .status(409)
        .json({ error: 'Det finns redan en turnering med det datumet, klockslaget och namnet' });
      return;
    }
    const input = await this.store.input();
    input.tournaments.push({ id, tournament: parsed.tournament });
    if (!(await this.check(input, res))) return;
    await this.store.saveTournament(id, parsed.tournament);
    res.status(201).json({ id, status: await this.builder.rebuild() });
  };

  private readonly putTournament: RequestHandler = async (req, res) => {
    const oldId = String(req.params.id);
    if (!(await this.store.tournament(oldId))) {
      res.status(404).json({ error: 'Turneringen hittades inte' });
      return;
    }
    const parsed = ResultsApi.parseTournamentBody(req.body);
    if (typeof parsed === 'string') {
      res.status(400).json({ error: parsed });
      return;
    }
    // A new date or time gives the tournament a new id; the name part is kept.
    const id = TournamentFile.id(parsed.date, parsed.time, oldId.slice(16));
    if (!TournamentFile.isValidId(id)) {
      res.status(400).json({ error: 'Datumet eller klockslaget är ogiltigt' });
      return;
    }
    if (id !== oldId && (await this.store.tournament(id))) {
      res
        .status(409)
        .json({ error: 'Det finns redan en turnering med det datumet, klockslaget och namnet' });
      return;
    }
    const input = await this.store.input();
    input.tournaments = input.tournaments.filter((stored) => stored.id !== oldId);
    input.tournaments.push({ id, tournament: parsed.tournament });
    if (!(await this.check(input, res))) return;
    await this.store.saveTournament(id, parsed.tournament);
    if (id !== oldId) {
      await this.store.deleteTournament(oldId);
      await this.pages.delete(TournamentFile.slug(oldId));
    }
    res.json({ id, status: await this.builder.rebuild() });
  };

  private readonly deleteTournament: RequestHandler = async (req, res) => {
    const id = String(req.params.id);
    if (!(await this.store.deleteTournament(id))) {
      res.status(404).json({ error: 'Turneringen hittades inte' });
      return;
    }
    await this.pages.delete(TournamentFile.slug(id));
    res.json({ status: await this.builder.rebuild() });
  };

  /** Returns an error message, or the tournament with its date and time. */
  private static parseTournamentBody(
    body: unknown,
  ): { date: string; time: string; tournament: Tournament } | string {
    const { date, time, tournament } = (body ?? {}) as Record<string, unknown>;
    if (typeof date !== 'string' || !DATE_PATTERN.test(date)) {
      return 'Datumet måste skrivas som åååå-mm-dd';
    }
    if (typeof time !== 'string' || !TIME_PATTERN.test(time)) {
      return 'Klockslaget måste skrivas som tt:mm';
    }
    const parsed = TournamentFile.parse(tournament);
    return typeof parsed === 'string' ? parsed : { date, time, tournament: parsed };
  }

  /** The part of a tournament's id that comes from its name: without the club and the number. */
  private static stem(name: string): string {
    return name
      .replace(/^UBGF\s+/i, '')
      .replace(/\s*\b(?:HT|VT)\s*#?\s*\d+\s*$/i, '')
      .trim();
  }

  // --- SBGF ---------------------------------------------------------------------

  /**
   * The tournaments SBGF has registered in the last days that are not stored
   * here yet, each with a proposal: whether it is the club's own, and whether
   * it counts in Poängjakten. SBGF lists the tournaments of every club.
   */
  private readonly searchSbgf: RequestHandler = async (req, res) => {
    const days = Number(req.query.days);
    if (!Number.isInteger(days) || days < 1 || days > MAX_SBGF_DAYS) {
      res.status(400).json({ error: `Antalet dagar måste vara mellan 1 och ${MAX_SBGF_DAYS}` });
      return;
    }
    try {
      const [found, stored] = await Promise.all([
        this.sbgf.searchDays(days, new Date()),
        this.store.tournaments(),
      ]);
      // A tournament fetched here carries its SBGF number; the older ones are known by date and name.
      const numbers = new Set(stored.map(({ tournament }) => tournament.sbgfId));
      const named = new Set(
        stored.map(({ id, tournament }) =>
          ResultsApi.nameKey(TournamentFile.date(id), tournament.name),
        ),
      );
      const fresh = found.filter(
        (tournament) =>
          !numbers.has(tournament.id) &&
          !named.has(ResultsApi.nameKey(tournament.date, tournament.name)),
      );
      res.json({
        tournaments: fresh.map((tournament) => ({
          ...tournament,
          ...SbgfClient.classify(tournament.name),
        })),
        alreadyFetched: found.length - fresh.length,
      });
    } catch (err) {
      console.error(err);
      res
        .status(502)
        .json({ error: 'Det gick inte att hämta turneringar från SBGF. Försök igen om en stund.' });
    }
  };

  /** A date and a name as one key, the name without regard to case and spacing. */
  private static nameKey(date: string, name: string): string {
    return `${date}|${name.trim().toLowerCase().replace(/\s+/g, ' ')}`;
  }

  private readonly getSbgfDraft: RequestHandler = async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
      res.status(400).json({ error: 'Turneringens nummer hos SBGF är ogiltigt' });
      return;
    }
    try {
      const draft = await this.sbgf.draft(id, await this.store.players());
      if (!draft) {
        res.status(404).json({ error: 'SBGF har inga matcher för den turneringen' });
        return;
      }
      res.json(draft);
    } catch (err) {
      console.error(err);
      res
        .status(502)
        .json({ error: 'Det gick inte att hämta turneringen från SBGF. Försök igen om en stund.' });
    }
  };

  // --- players ------------------------------------------------------------------

  /** The players with what the results say about them: rating, latest match, active or not. */
  private readonly listPlayers: RequestHandler = async (_req, res) => {
    const players = await this.store.players();
    let rating = new Map<string, number>();
    let active = new Set<string>();
    const latest = new Map<string, string>();
    try {
      const results = await this.builder.compute();
      rating = results.ratings;
      active = results.activePlayers;
      for (const match of results.matches) {
        latest.set(match.winner.name, match.tournament.date);
        latest.set(match.loser.name, match.tournament.date);
      }
    } catch (err) {
      // The list must still open when a tournament is faulty: that is where it gets corrected.
      if (!(err instanceof ResultsError)) throw err;
    }
    res.json(
      players.map((player) => ({
        ...player,
        rating: rating.get(player.name) ?? player.startRating,
        lastMatch: latest.get(player.name) ?? null,
        active: active.has(player.name),
      })),
    );
  };

  private readonly createPlayer: RequestHandler = async (req, res) => {
    const player = ResultsStore.parsePlayer(req.body);
    if (typeof player === 'string') {
      res.status(400).json({ error: player });
      return;
    }
    const players = ResultsStore.parsePlayers([...(await this.store.players()), player]);
    if (typeof players === 'string') {
      res.status(409).json({ error: players });
      return;
    }
    await this.store.savePlayers(players);
    res.status(201).json({ player, status: await this.builder.rebuild() });
  };

  private readonly putPlayer: RequestHandler = async (req, res) => {
    const name = String(req.params.name);
    const current = await this.store.players();
    const old = current.find((player) => player.name === name);
    if (!old) {
      res.status(404).json({ error: 'Spelaren hittades inte' });
      return;
    }
    const player = ResultsStore.parsePlayer(req.body);
    if (typeof player === 'string') {
      res.status(400).json({ error: player });
      return;
    }
    const players = ResultsStore.parsePlayers(
      current.map((other) => (other === old ? player : other)),
    );
    if (typeof players === 'string') {
      res.status(409).json({ error: players });
      return;
    }
    // Matches name the player by name or alias: follow a change of either.
    const renames = new Map<string, string>();
    if (old.name !== player.name) renames.set(old.name, player.name);
    if (old.alias && old.alias !== player.alias)
      renames.set(old.alias, player.alias ?? player.name);
    const input = await this.store.input();
    input.players = players;
    const changed = ResultsApi.rename(input, renames);
    if (!(await this.check(input, res))) return;
    for (const stored of changed) await this.store.saveTournament(stored.id, stored.tournament);
    await this.store.savePlayers(players);
    res.json({ player, status: await this.builder.rebuild() });
  };

  private readonly deletePlayer: RequestHandler = async (req, res) => {
    const name = String(req.params.name);
    const players = await this.store.players();
    const player = players.find((other) => other.name === name);
    if (!player) {
      res.status(404).json({ error: 'Spelaren hittades inte' });
      return;
    }
    const keys = new Set([player.name, player.alias ?? player.name]);
    const used = (await this.store.tournaments()).some(({ tournament }) =>
      tournament.rounds.some((round) =>
        round.matches.some((m) => keys.has(m.p1) || keys.has(m.p2)),
      ),
    );
    if (used) {
      res.status(409).json({ error: 'Spelaren har spelat matcher och kan inte tas bort' });
      return;
    }
    await this.store.savePlayers(players.filter((other) => other !== player));
    res.json({ status: await this.builder.rebuild() });
  };

  /** Replaces names in every tournament of `input`. Returns the tournaments that changed. */
  private static rename(
    input: ResultsInput,
    renames: Map<string, string>,
  ): ResultsInput['tournaments'] {
    if (renames.size === 0) return [];
    const changed: ResultsInput['tournaments'] = [];
    for (const stored of input.tournaments) {
      let touched = false;
      const swap = (name: string): string => {
        const replacement = renames.get(name);
        if (replacement === undefined) return name;
        touched = true;
        return replacement;
      };
      for (const round of stored.tournament.rounds) {
        for (const match of round.matches) {
          match.p1 = swap(match.p1);
          match.p2 = swap(match.p2);
        }
        if (round.winner) round.winner = swap(round.winner);
        if (round.winners) round.winners = round.winners.map(swap);
      }
      if (touched) changed.push(stored);
    }
    return changed;
  }

  // --- seasons ------------------------------------------------------------------

  private readonly getSeasons: RequestHandler = async (_req, res) => {
    res.json(await this.store.seasons());
  };

  private readonly putSeasons: RequestHandler = async (req, res) => {
    const seasons = ResultsStore.parseSeasons(req.body);
    if (typeof seasons === 'string') {
      res.status(400).json({ error: seasons });
      return;
    }
    await this.store.saveSeasons(seasons);
    res.json({ seasons, status: await this.builder.rebuild() });
  };

  // --- the rating diagrams -------------------------------------------------------

  private readonly getDiagram: RequestHandler = async (_req, res) => {
    res.json(await this.store.diagram());
  };

  /** Checks the settings sent and that every player in them exists. */
  private async parseDiagram(body: unknown, res: Parameters<RequestHandler>[1]) {
    const settings = ResultsStore.parseDiagram(body);
    if (typeof settings === 'string') {
      res.status(400).json({ error: settings });
      return undefined;
    }
    const names = new Set((await this.store.players()).map((player) => player.name));
    const unknown = [...settings.under1600, ...settings.over1600].find(
      (player) => !names.has(player.name),
    );
    if (unknown) {
      res.status(400).json({ error: `${unknown.name} finns inte bland spelarna` });
      return undefined;
    }
    return settings;
  }

  private readonly putDiagram: RequestHandler = async (req, res) => {
    const settings = await this.parseDiagram(req.body, res);
    if (!settings) return;
    await this.store.saveDiagram(settings);
    res.json({ settings, status: await this.builder.rebuild() });
  };

  /**
   * The two diagrams as they would be with the settings sent, without storing
   * them: what the administration shows while they are being changed.
   */
  private readonly previewDiagram: RequestHandler = async (req, res) => {
    const settings = await this.parseDiagram(req.body, res);
    if (!settings) return;
    const input = await this.store.input();
    input.diagram = settings;
    try {
      const results = await this.builder.compute(input);
      res.json({ under1600: results.diagramUnder1600, over1600: results.diagramOver1600 });
    } catch (err) {
      if (!(err instanceof ResultsError)) throw err;
      res.status(400).json({ error: err.message });
    }
  };

  // --- räkna om allt --------------------------------------------------------------

  private readonly getStatus: RequestHandler = async (_req, res) => {
    res.json((await this.builder.status()) ?? null);
  };

  private readonly rebuild: RequestHandler = async (_req, res) => {
    const status: RebuildStatus = await this.builder.rebuild();
    res.json(status);
  };

  /**
   * Computes the results from `input` to see that they can be computed.
   * Answers 400 with what is wrong and returns false when they cannot.
   */
  private async check(input: ResultsInput, res: Parameters<RequestHandler>[1]): Promise<boolean> {
    try {
      await this.builder.compute(input);
      return true;
    } catch (err) {
      if (!(err instanceof ResultsError)) throw err;
      res.status(400).json({ error: err.message });
      return false;
    }
  }
}
