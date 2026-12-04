import type { PageStore } from './PageStore.js';
import { ResultsCalculator, type Results } from './ResultsCalculator.js';
import { ResultsError } from './ResultsError.js';
import { ResultsPages } from './ResultsPages.js';
import type { ResultsStore } from './ResultsStore.js';
import type { ResultsInput } from './resultsTypes.js';

/** What a rebuild did, as the administration page shows it. */
export interface RebuildStatus {
  /** When the rebuild ran, as an ISO timestamp. */
  at: string;
  ok: boolean;
  tournaments: number;
  players: number;
  /** How many pages were written because their content changed. */
  pagesWritten: number;
  /** What stopped the rebuild: nothing was written. In Swedish. */
  errors: string[];
  /** What should be looked at, though the rebuild went through. In Swedish. */
  warnings: string[];
}

/**
 * "Räkna om allt": reads every player and tournament, computes everything from
 * the beginning and writes the pages. Nothing computed earlier is used, so the
 * pages always follow from the files, and running it again changes nothing.
 * When the files hold an error nothing is written: the pages stay as they were.
 */
export class ResultsBuilder {
  /** Rebuilds queue up, so two never write pages at the same time. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly store: ResultsStore,
    private readonly pages: PageStore,
    /** The date that decides who is active; tests pin it. */
    private readonly today: () => Date = () => new Date(),
  ) {}

  rebuild(): Promise<RebuildStatus> {
    const run = this.queue.then(() => this.run());
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** The summary of the last rebuild. */
  status(): Promise<RebuildStatus | undefined> {
    return this.store.status<RebuildStatus>();
  }

  /** Computes the results without writing anything; throws `ResultsError` on a fault in the files. */
  async compute(input?: ResultsInput): Promise<Results> {
    return ResultsCalculator.compute(
      input ?? (await this.store.input()),
      ResultsCalculator.oneYearBefore(this.today()),
    );
  }

  private async run(): Promise<RebuildStatus> {
    const status: RebuildStatus = {
      at: this.today().toISOString(),
      ok: false,
      tournaments: 0,
      players: 0,
      pagesWritten: 0,
      errors: [],
      warnings: [],
    };
    try {
      const input = await this.store.input();
      status.tournaments = input.tournaments.length;
      status.players = input.players.length;
      const results = await this.compute(input);
      status.warnings = results.warnings;
      status.pagesWritten = (await new ResultsPages(this.pages).write(results)).length;
      status.ok = true;
    } catch (err) {
      if (!(err instanceof ResultsError)) throw err;
      status.errors = [err.message];
    }
    await this.store.saveStatus(status);
    return status;
  }
}
