import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { RequestHandler } from 'express';
import type { User } from './Db.js';
import { Roles } from './Roles.js';

/** How the exchange with GitHub is going, as the administration shows it. */
export interface ContentSyncStatus {
  /** False when the site does not commit its content (`CONTENT_GIT_SYNC` is not set). */
  enabled: boolean;
  ok: boolean;
  /** When everything here was last known to be on GitHub too, as an ISO timestamp. */
  lastSyncedAt: string | null;
  /** How many commits wait to be pushed. */
  pending: number;
  /** What is wrong, in Swedish. */
  error: string | null;
}

interface Identity {
  name: string;
  email: string;
}

interface GitResult {
  code: number;
  stdout: string;
  stderr: string;
}

/** Something that stops the exchange: the Swedish text for administrators, and details for the log. */
class SyncProblem extends Error {
  constructor(
    message: string,
    readonly details = '',
  ) {
    super(message);
  }
}

/** Commits no editor made, and the committer of all of them. */
const SITE: Identity = { name: 'UBGF webbplats', email: 'site@ubgf.invalid' };

/** A network command that takes longer is stopped; less than systemd waits for a service to stop. */
const NETWORK_TIMEOUT_MS = 60_000;
/** How many times a push is tried when others push at the same moment. */
const MAX_PUSH_ATTEMPTS = 3;

/**
 * The git checkout the content lives in. Every change made on the site is
 * committed at once, and the commits are exchanged with GitHub in the
 * background, so an edit never waits for GitHub and is never lost to it.
 *
 * The working tree is what visitors read. Changes from GitHub are therefore
 * merged only after checking, without touching a file, that they merge cleanly,
 * and nothing is ever rebased or force-pushed.
 */
export class ContentRepo {
  /** Git commands that change something queue up, so two never run at the same time. */
  private queue: Promise<unknown> = Promise.resolve();
  private interval?: NodeJS.Timeout;
  private timeout?: NodeJS.Timeout;
  private stopped = false;
  private problem: SyncProblem | null = null;
  private lastSyncedAt: string | null = null;

  constructor(
    private readonly dir: string,
    private readonly branch: string,
    /** The directories that are committed; nothing outside them ever is. */
    private readonly contentDirs: string[],
    private readonly timing = { afterCommitMs: 10_000, intervalMs: 5 * 60_000 },
  ) {}

  /** The status of a site that does not commit its content. */
  static readonly DISABLED: ContentSyncStatus = {
    enabled: false,
    ok: true,
    lastSyncedAt: null,
    pending: 0,
    error: null,
  };

  /** Exchanges changes with GitHub now and then regularly. Problems end up in the status. */
  start(): void {
    void this.sync();
    this.interval = setInterval(() => void this.sync(), this.timing.intervalMs);
    this.interval.unref();
  }

  /** Stops the timers and waits for git to finish. What is not pushed is pushed at the next start. */
  async stop(): Promise<void> {
    this.stopped = true;
    clearInterval(this.interval);
    clearTimeout(this.timeout);
    await this.queue;
  }

  async status(): Promise<ContentSyncStatus> {
    return {
      enabled: true,
      ok: this.problem === null,
      lastSyncedAt: this.lastSyncedAt,
      pending: await this.pending(),
      error: this.problem?.message ?? null,
    };
  }

  /**
   * Commits what an administrator's request changed, once it has succeeded.
   * Requests that change no file leave nothing to commit. Mount it before the
   * routes that write content, and after the session.
   */
  readonly recordChanges: RequestHandler = (req, res, next) => {
    const { method, user } = req;
    if (method !== 'GET' && method !== 'HEAD' && user && Roles.isAdmin(user)) {
      const url = req.originalUrl;
      res.on('finish', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) return;
        void this.commit(ContentRepo.identity(user), ContentRepo.describe(method, url));
      });
    }
    next();
  };

  /** Commits every change to the content, if there is any, and plans a push. */
  commit(author: Identity, message: string): Promise<void> {
    return this.enqueue(async () => {
      try {
        await this.check();
        if (!(await this.commitAll(author, message))) return;
      } catch (err) {
        this.fail(err);
      }
      // After a failure too: a sync commits what is left.
      this.planSync();
    });
  }

  /** Commits what is left, merges what is new on GitHub and pushes. Never throws. */
  sync(): Promise<void> {
    return this.enqueue(async () => {
      if (this.stopped) return;
      try {
        await this.check();
        await this.commitAll(SITE, 'Save content changed outside the site');
        await this.exchange();
        if (this.problem) console.log('The content is in step with GitHub again.');
        this.problem = null;
        this.lastSyncedAt = new Date().toISOString();
      } catch (err) {
        this.fail(err);
      }
    });
  }

  private enqueue(task: () => Promise<void>): Promise<void> {
    const run = this.queue.then(task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private planSync(): void {
    if (this.stopped) return;
    clearTimeout(this.timeout);
    this.timeout = setTimeout(() => void this.sync(), this.timing.afterCommitMs);
    this.timeout.unref();
  }

  private fail(err: unknown): void {
    const problem =
      err instanceof SyncProblem
        ? err
        : new SyncProblem('Ett oväntat fel uppstod i git. Se serverns logg.', String(err));
    // The same problem returns at every attempt: log it once.
    if (problem.message !== this.problem?.message || problem.details !== this.problem.details) {
      console.error(`Content sync: ${problem.message}\n${problem.details}`.trimEnd());
    }
    this.problem = problem;
  }

  // --- git ------------------------------------------------------------------------

  /** Throws unless the directory is a checkout of the branch with no merge under way. */
  private async check(): Promise<void> {
    const top = await this.git(['rev-parse', '--show-toplevel']);
    const head = await this.git(['symbolic-ref', '--short', 'HEAD']);
    if (
      top.code !== 0 ||
      path.resolve(top.stdout.trim()) !== (await fs.realpath(this.dir)) ||
      head.stdout.trim() !== this.branch
    ) {
      throw new SyncProblem(
        `Webbplatsens katalog på servern är inte en git-kopia med grenen ”${this.branch}” utcheckad.`,
        top.stderr + head.stderr,
      );
    }
    if ((await this.git(['rev-parse', '-q', '--verify', 'MERGE_HEAD'])).code === 0) {
      throw new SyncProblem('En sammanslagning pågår på servern och måste slutföras där.');
    }
  }

  /** Commits the content directories, and only them. Returns false when nothing had changed. */
  private async commitAll(author: Identity, message: string): Promise<boolean> {
    const changed = ContentRepo.paths(
      await this.run([
        'status',
        '--porcelain',
        '-z',
        '--no-renames',
        '--untracked-files=all',
        '--',
        ...this.contentDirs,
      ]),
    ).map((entry) => entry.slice(3)); // each is "XY path"
    const files = changed.filter((file) => !file.endsWith('.tmp')); // half-written by a store
    if (files.length === 0) return false;

    const fromInput = ['--pathspec-from-file=-', '--pathspec-file-nul'];
    await this.run(['add', '-A', ...fromInput], { input: files.join('\0') });
    const staged = ContentRepo.paths(
      await this.run([
        'diff',
        '--cached',
        '--name-only',
        '-z',
        '--no-renames',
        'HEAD',
        '--',
        ...this.contentDirs,
      ]),
    );
    if (staged.length === 0) return false;
    // Naming the files keeps anything else that happens to be staged out of the commit.
    await this.run(['commit', '--quiet', '-m', message, ...fromInput], {
      input: staged.join('\0'),
      author,
    });
    return true;
  }

  private async exchange(): Promise<void> {
    const ref = `refs/heads/${this.branch}`;
    for (let attempt = 1; ; attempt++) {
      const fetched = await this.network(['fetch', '--quiet', '--no-tags', 'origin', `+${ref}:${this.remoteRef}`]); // prettier-ignore
      if (fetched.code !== 0) {
        throw new SyncProblem(
          'Servern får ingen kontakt med GitHub. Ett nytt försök görs automatiskt.',
          fetched.stderr,
        );
      }
      await this.merge();
      if ((await this.pending()) === 0 || this.stopped) return;

      const pushed = await this.network(['push', '--quiet', 'origin', `HEAD:${ref}`]);
      if (pushed.code === 0) return;
      // Someone pushed since the fetch: start again from what they pushed.
      const overtaken = /\[rejected\]/.test(pushed.stderr);
      if (!overtaken || attempt === MAX_PUSH_ATTEMPTS) {
        throw new SyncProblem(
          'GitHub tog inte emot ändringarna. Ett nytt försök görs automatiskt; kontrollera annars att serverns nyckel får skriva.',
          pushed.stderr,
        );
      }
    }
  }

  /** Merges what was fetched, unless that would leave a conflict. */
  private async merge(): Promise<void> {
    // The commit itself, so that what is merged is exactly what was checked.
    const theirs = (await this.run(['rev-parse', this.remoteRef])).trim();
    if ((await this.git(['merge-base', '--is-ancestor', theirs, 'HEAD'])).code === 0) return;

    // Merges in git's object store only: no file visitors read is touched.
    const trial = await this.git(['merge-tree', '--write-tree', '--name-only', 'HEAD', theirs]);
    if (trial.code === 1) {
      throw new SyncProblem(
        'Samma innehåll har ändrats både här och på GitHub. Ändringarna måste slås ihop för hand på servern.',
        trial.stdout,
      );
    }
    if (trial.code !== 0) throw new Error(trial.stderr);

    const merged = await this.git(['merge', '--quiet', '--ff', '-m', 'Merge changes from GitHub', theirs]); // prettier-ignore
    if (merged.code !== 0) {
      // Git refuses when a file was saved a moment ago. The next sync commits that file first.
      await this.git(['merge', '--abort']);
      throw new SyncProblem(
        'Ändringarna från GitHub kunde inte hämtas in. Ett nytt försök görs automatiskt.',
        merged.stderr,
      );
    }
  }

  private get remoteRef(): string {
    return `refs/remotes/origin/${this.branch}`;
  }

  private async pending(): Promise<number> {
    const count = await this.git(['rev-list', '--count', `${this.remoteRef}..HEAD`]);
    return count.code === 0 ? Number(count.stdout) : 0;
  }

  /** A command that talks to GitHub: it never asks questions, and gives up after a while. */
  private async network(args: string[]): Promise<GitResult> {
    // GIT_SSH_COMMAND overrides core.sshCommand, where the deploy key is named, so build on it.
    const configured = (await this.git(['config', 'core.sshCommand'])).stdout.trim();
    const ssh = process.env.GIT_SSH_COMMAND || configured || 'ssh';
    return this.git(args, {
      env: { GIT_SSH_COMMAND: `${ssh} -o BatchMode=yes` },
      timeout: NETWORK_TIMEOUT_MS,
    });
  }

  /** Runs git and returns its output; throws when it fails. */
  private async run(
    args: string[],
    options: { input?: string; author?: Identity } = {},
  ): Promise<string> {
    const result = await this.git(args, options);
    if (result.code !== 0) throw new Error(`git ${args[0]}: ${result.stderr}`);
    return result.stdout;
  }

  private git(
    args: string[],
    options: {
      input?: string;
      author?: Identity;
      env?: Record<string, string>;
      timeout?: number;
    } = {},
  ): Promise<GitResult> {
    const author = options.author ?? SITE;
    return new Promise((resolve) => {
      const child = execFile(
        'git',
        // Paths are file names, never patterns.
        ['--literal-pathspecs', '-c', 'commit.gpgSign=false', ...args],
        {
          cwd: this.dir,
          timeout: options.timeout,
          maxBuffer: 64 * 1024 * 1024,
          env: {
            ...process.env,
            LC_ALL: 'C',
            GIT_TERMINAL_PROMPT: '0',
            GIT_AUTHOR_NAME: author.name,
            GIT_AUTHOR_EMAIL: author.email,
            GIT_COMMITTER_NAME: SITE.name,
            GIT_COMMITTER_EMAIL: SITE.email,
            ...options.env,
          },
        },
        (err, stdout, stderr) => {
          const code = err ? (typeof err.code === 'number' ? err.code : -1) : 0;
          resolve({ code, stdout, stderr: stderr || (err?.message ?? '') });
        },
      );
      // Git may end without reading its input; its exit code says what went wrong.
      child.stdin?.on('error', () => undefined);
      child.stdin?.end(options.input ?? '');
    });
  }

  private static paths(output: string): string[] {
    return output.split('\0').filter(Boolean);
  }

  // --- what a commit says -----------------------------------------------------------

  /** An editor as the author of a commit: by name, never with their email address. */
  static identity(user: Pick<User, 'id' | 'name'>): Identity {
    const name = ContentRepo.oneLine(user.name.replace(/[<>]/g, ' '));
    // A user without a name has their email address as name.
    const usable = /[\p{L}\p{N}]/u.test(name) && !name.includes('@');
    return {
      name: usable ? name : `Användare ${user.id}`,
      email: `user-${user.id}@ubgf.invalid`,
    };
  }

  /** What a request did, from its method and address: `Edit page regler`. */
  static describe(method: string, url: string): string {
    const [, , area = '', ...rest] = url.split('?')[0]!.split('/');
    const decoded = rest.map((part) => decodeURIComponent(part));
    const verb = method === 'DELETE' ? 'Delete' : method === 'POST' ? 'Add' : 'Edit';
    if (area === 'pages') return ContentRepo.oneLine(`${verb} page ${decoded.join('/')}`);
    if (area === 'images') return ContentRepo.oneLine(`${verb} image ${decoded.join('/')}`);
    const [kind = '', ...item] = decoded;
    const what =
      {
        tournaments: `${verb} tournament`,
        players: `${verb} player`,
        seasons: 'Edit the seasons of Poängjakten',
        diagram: 'Edit the rating diagram',
        rebuild: 'Recompute the results',
      }[kind] ?? `${verb} ${kind}`;
    return ContentRepo.oneLine(`${what} ${item.join('/')}`);
  }

  private static oneLine(text: string): string {
    return text.replace(/[\p{Cc}\s]+/gu, ' ').trim();
  }
}
