import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { RatingFormula } from '../src/RatingFormula.js';
import { ResultsCalculator, type Results } from '../src/ResultsCalculator.js';
import { ResultsStore } from '../src/ResultsStore.js';
import type { Player, ResultsInput, Tournament } from '../src/resultsTypes.js';
import { TournamentReader } from '../src/TournamentReader.js';

/**
 * The club's real tournaments from 2020 to 2025, copied into the fixtures.
 * The expected values are those of the club's earlier results program (its
 * `results_test.clj`), which this code replaces: they must not change.
 */
const FIXTURES = path.join(import.meta.dirname, 'fixtures/results');

/** One year before the last tournament of 2025, which pins who counts as active. */
const ONE_YEAR_AGO = '2024-12-11';

describe('the real tournaments 2020-2025', () => {
  let results: Results;

  beforeAll(async () => {
    results = ResultsCalculator.compute(await new ResultsStore(FIXTURES).input(), ONE_YEAR_AGO);
  });

  it('reads every tournament, the latest first', () => {
    expect(results.tournaments).toHaveLength(189);
    expect(results.lastTournamentDate).toBe('2025-12-11');
    expect(results.tournaments[0]).toMatchObject({
      date: '2025-12-11',
      name: 'UBGF poängjaktsslutspel',
    });
    expect(results.tournaments.at(-1)).toMatchObject({
      date: '2020-01-04',
      name: 'UBGF Nyårsrullen - Main',
    });
    const dates = results.tournaments.map((tournament) => tournament.date);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  it('rates every match', () => {
    expect(results.matches).toHaveLength(3209);
    expect(results.matches[0]).toMatchObject({
      winner: { name: 'Patrick Kimari' },
      loser: { name: 'Robert Karlsson' },
    });
    expect(results.matches.at(-1)).toMatchObject({
      winner: { name: 'Andreas Gidlöf' },
      loser: { name: 'Daniel Robertsson' },
    });
  });

  it('gives the same ratings as the earlier program, to the last decimal', () => {
    expect(results.ratings.get('Johan Norberg')).toBe(1735.66);
    expect(results.ratings.get('Dennis Nilsson')).toBe(1731.2299999999998);
    expect(results.ratings.get('Patrick Kimari')).toBe(1728.4599999999998);
    expect(results.ratings.has('Bye')).toBe(false);
  });

  it('counts as active those who played in the last year', () => {
    expect(results.activePlayers.size).toBe(70);
    expect(results.activePlayers.has('Bye')).toBe(false);
    expect(results.activePlayers.has('Johan Norberg')).toBe(true);
    expect(results.activePlayers.has('Andreas Widerlöv')).toBe(true);
  });

  it('ranks the active players by rating', () => {
    expect(results.ranking.map((row) => row.rank)).toEqual(
      Array.from({ length: 70 }, (_, i) => i + 1),
    );
    expect(results.ranking.map((row) => row.name)).toEqual([
      'Johan Norberg',
      'Dennis Nilsson',
      'Patrick Kimari',
      'Mikael Nilsson',
      'Ali Marankoz',
      'Joakim Tengstrand',
      'Mehmet Özkan',
      'Andreas Gidlöf',
      'Roland Sahlén',
      'Dan Sandberg',
      'Daniel Robertsson',
      'Einar Tryggvason',
      'Siavash Hooshmand',
      'Zhina Bergström',
      'Razmik Mehrabi',
      'Andreas Widerlöv',
      'Ola Hamring',
      'Robert Karlsson',
      'Bijan Rafiee',
      'Essi',
      'Madelene von Gerber',
      'Marcus Ekholm',
      'Warner Solomon (GB)',
      'Lars Kjestrup',
      'Konrad Fröschl',
      'Jalil Kiabi',
      'Stefan Hörbing',
      'Acef Kia Kajouri',
      'Jonas Boväng',
      'John Dahlberg',
      'Mohamad Badiei',
      'Jamshid Arani',
      'Tommy Berggren',
      'Hans Moberg',
      'Jacob',
      'Elis Sadjak',
      'Bahram Khalagi',
      'Penelope Ripley',
      'Johan Uggla',
      'Johannes Mårlöv',
      'Isak Moberg',
      'Roland Sundqvist',
      'Harald Schneilinger',
      'Tommy Anderssom',
      'Behyad Haji Shah',
      'Mikael Primer',
      'Ali Teymur Karaman',
      'Johan Eriksson',
      'Jakob Johansson',
      'Jamil Mammadzsde',
      'Ardeshir',
      'Lorena Masi',
      'Petter Bengtsson',
      'Lena Sahlen',
      'Robert Ricciuti',
      'Sara Nygren',
      'Ruzmik Shanazari',
      'Michael Löfblad',
      'Martin Wester',
      'Lisa Larsson',
      'Jacob Appelblom',
      'Mattias Rosendahl',
      'Nenne Grkovic',
      'Albert Baghdasarian',
      'Linnea Edlund',
      'Fredrik Ångman',
      'Cilla Clark',
      'Zhouhaier Jha',
      'Anders Lövgren',
      'Simon Olsson',
    ]);
  });

  it('counts each season of Poängjakten', () => {
    const summary = results.seasons.map(({ season, date, tournaments, rows }) => [
      `${season.term} ${season.year}`,
      date,
      tournaments.length,
      rows.length,
    ]);
    expect(summary).toEqual([
      ['host 2026', undefined, 0, 0],
      ['var 2026', undefined, 0, 0],
      ['host 2025', '2025-12-04', 15, 29],
      ['var 2025', '2025-05-29', 20, 39],
      ['host 2024', '2024-12-06', 15, 29],
      ['var 2024', '2024-05-30', 19, 27],
      ['host 2023', '2023-12-07', 15, 21],
      ['var 2023', '2023-05-25', 18, 20],
      ['host 2022', '2022-12-08', 15, 17],
      ['var 2022', '2022-05-26', 16, 16],
      ['host 2021', '2021-12-09', 14, 16],
      ['var 2020', '2020-03-19', 11, 13],
    ]);
    const autumn = results.seasons.find(
      ({ season }) => season.year === 2025 && season.term === 'host',
    )!;
    expect(autumn.rows.slice(0, 5).map((row) => [row.name, row.points])).toEqual([
      ['Andreas Gidlöf', 43],
      ['Mehmet Özkan', 42],
      ['Patrick Kimari', 40],
      ['Cilla Clark', 35],
      ['Albert Baghdasarian', 34],
    ]);
  });

  it('follows the chosen players week by week in the diagrams', () => {
    const under = results.diagramUnder1600;
    expect(under.periods).toHaveLength(146);
    expect(under.periods[0]).toBe('2022-1');
    expect(under.periods.at(-1)).toBe('2025-50');
    expect(under.players.map((player) => player.name)).toEqual([
      'Albert',
      'Ani',
      'Dan',
      'Cilla',
      'Razmik',
      'Sia',
      'Simon',
    ]);
    expect(under.players[0]!.ratings).toHaveLength(146);
    expect(under.players[0]!.color).toEqual([123, 148, 192]);
    expect(results.diagramOver1600.periods).toEqual(under.periods);
    expect(results.diagramOver1600.players.map((player) => player.name)).toEqual([
      'Dennis',
      'Ali',
      'Patrick',
      'Johan',
      'Robert',
      'Dan',
    ]);
  });
});

describe('a small tournament', () => {
  const players: Player[] = [
    { name: 'Anna', startRating: 1500 },
    { name: 'Bo', startRating: 1600 },
    { name: 'Cia', startRating: 1500 },
    { name: 'Dan', startRating: 1500 },
  ];
  const input = (
    tournament: Tournament,
    id = '2026-10-08-1830-torsdagsturnering',
  ): ResultsInput => ({
    players,
    tournaments: [{ id, tournament }],
    seasons: [{ year: 2026, term: 'host', start: '2026-07-01', end: '2026-12-31' }],
    diagram: { startYear: 2022, under1600: [], over1600: [] },
  });
  const cup = (wo: boolean): Tournament => ({
    name: 'Test',
    poangjakt: true,
    rounds: [
      {
        round: 1,
        length: 7,
        matches: [
          { p1: 'Anna', p2: 'Bo', ...(wo ? { wo: true } : {}) },
          { p1: 'Cia', p2: 'Bye' },
        ],
      },
      { round: 2, length: 7, matches: [{ p1: 'Anna', p2: 'Cia' }], winner: 'Cia' },
    ],
  });

  it('moves rating from the loser to the winner', () => {
    const results = ResultsCalculator.compute(input(cup(false)), '2025-12-01');
    // 1500 beating 1600 over 7 points.
    expect(results.matches[0]).toMatchObject({ rated: true, adjustment: 6.09 });
    expect(results.matches[0]!.winner.newRating).toBe(1506.09);
    expect(results.matches[0]!.loser.newRating).toBe(1593.91);
  });

  it('does not rate a walk-over or a bye', () => {
    const results = ResultsCalculator.compute(input(cup(true)), '2025-12-01');
    expect(results.matches[0]).toMatchObject({ rated: false, adjustment: 0, winningPercent: 100 });
    expect(results.matches[1]).toMatchObject({
      rated: false,
      winner: { name: 'Cia' },
      loser: { name: 'Bye' },
    });
    expect(results.ratings.get('Bo')).toBe(1600);
  });

  it('counts a walk-over as a win in Poängjakten, but not a bye', () => {
    const rows = ResultsCalculator.compute(input(cup(true)), '2025-12-01').seasons[0]!.rows;
    // Cia: winner (5) and one won match (the bye is no win). Anna: second (3) and the walk-over.
    expect(rows.map((row) => [row.name, row.points, row.wins])).toEqual([
      ['Cia', 6, 1],
      ['Anna', 4, 1],
      ['Bo', 1, 0],
    ]);
  });

  it('takes the winners of a Monrad round from the round itself', () => {
    const monrad: Tournament = {
      name: 'Monrad',
      poangjakt: false,
      rounds: [
        {
          round: 1,
          length: 5,
          matches: [
            { p1: 'Anna', p2: 'Bo' },
            { p1: 'Cia', p2: 'Dan' },
          ],
          winners: ['Bo', 'Dan'],
        },
        {
          round: 2,
          length: 5,
          matches: [
            { p1: 'Anna', p2: 'Dan' },
            { p1: 'Bo', p2: 'Cia' },
          ],
          winners: ['Dan', 'Cia'],
        },
        { round: 3, length: 5, matches: [{ p1: 'Dan', p2: 'Cia' }], winner: 'Dan' },
      ],
    };
    const results = ResultsCalculator.compute(input(monrad), '2025-12-01');
    expect(results.matches.map((match) => match.winner.name)).toEqual([
      'Bo',
      'Dan',
      'Dan',
      'Cia',
      'Dan',
    ]);
  });

  it('says which match has no winner', () => {
    const broken: Tournament = {
      name: 'Trasig',
      poangjakt: false,
      rounds: [{ round: 1, length: 5, matches: [{ p1: 'Anna', p2: 'Bo' }] }],
    };
    expect(() => ResultsCalculator.compute(input(broken), '2025-12-01')).toThrow(/vem som vann/);
  });

  it('refuses a player who is not in the list', () => {
    const unknown: Tournament = {
      name: 'Okänd',
      poangjakt: false,
      rounds: [{ round: 1, length: 5, matches: [{ p1: 'Anna', p2: 'Eva' }], winner: 'Anna' }],
    };
    expect(() => ResultsCalculator.compute(input(unknown), '2025-12-01')).toThrow(
      /Eva.*spelarlistan/,
    );
  });
});

describe('RatingFormula', () => {
  it('rounds a tie to the even digit', () => {
    expect(RatingFormula.rint(0.5)).toBe(0);
    expect(RatingFormula.rint(1.5)).toBe(2);
    expect(RatingFormula.rint(2.5)).toBe(2);
    expect(RatingFormula.rint(2.4)).toBe(2);
    expect(RatingFormula.rint(2.6)).toBe(3);
  });
});

describe('TournamentReader', () => {
  it('numbers weeks as ISO 8601 does', () => {
    expect(TournamentReader.isoWeek('2020-01-04')).toBe(1);
    expect(TournamentReader.isoWeek('2025-12-11')).toBe(50);
    expect(TournamentReader.isoWeek('2021-01-03')).toBe(53);
    expect(TournamentReader.isoWeek('2026-11-19')).toBe(47);
  });
});
