import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App.js';
import { Config } from '../src/Config.js';
import { ContentRepo } from '../src/ContentRepo.js';
import { Db } from '../src/Db.js';
import { ImageStore } from '../src/ImageStore.js';
import { LoginThrottle } from '../src/LoginThrottle.js';
import { PageStore } from '../src/PageStore.js';
import { ResultsStore } from '../src/ResultsStore.js';

const ADMIN = 'admin@example.com';
const USER = 'user@example.com';
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);

describe('ContentRepo', () => {
  let dir: string;
  let remote: string;
  let site: string;
  let developer: string;
  let db: Db;
  let app: App;
  let repo: ContentRepo;

  function git(cwd: string, ...args: string[]): string {
    const identity = ['-c', 'user.name=Dev', '-c', 'user.email=dev@example.com'];
    return execFileSync('git', [...identity, ...args], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  }

  async function write(root: string, file: string, text: string): Promise<void> {
    await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await fs.writeFile(path.join(root, file), text);
  }

  const read = (root: string, file: string) => fs.readFile(path.join(root, file), 'utf8');

  /** Commits and pushes a file as a developer would. */
  async function develop(file: string, text: string): Promise<void> {
    git(developer, 'pull', '--quiet', '--no-rebase');
    await write(developer, file, text);
    git(developer, 'add', '-A');
    git(developer, 'commit', '--quiet', '-m', `Change ${file}`);
    git(developer, 'push', '--quiet');
  }

  async function agentFor(email: string) {
    const agent = request.agent(app.express);
    await agent.post('/auth/dev').send({ email }).expect(200);
    return agent;
  }

  const body = (markdown: string) => ({ title: 'T', visibility: 'public', markdown });
  const subjects = (cwd: string) => git(cwd, 'log', '--format=%s', 'master').split('\n');

  /** Waits for the commit made after the response to a request. */
  const committed = (subject: string) =>
    vi.waitFor(() => expect(subjects(site)[0]).toBe(subject), { timeout: 5000 });

  beforeEach(async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ubgf-git-'));
    remote = path.join(dir, 'remote.git');
    site = path.join(dir, 'site');
    developer = path.join(dir, 'developer');
    git(dir, 'init', '--quiet', '--bare', '-b', 'master', remote);
    git(dir, 'init', '--quiet', '-b', 'master', developer);
    git(developer, 'remote', 'add', 'origin', remote);
    await write(
      developer,
      'content/pages/rules.md',
      '---\ntitle: R\nvisibility: public\n---\nold\n',
    );
    await write(
      developer,
      'content/pages/other.md',
      '---\ntitle: O\nvisibility: public\n---\nold\n',
    );
    await write(developer, 'server/code.ts', 'one\n');
    git(developer, 'add', '-A');
    git(developer, 'commit', '--quiet', '-m', 'Start');
    git(developer, 'push', '--quiet', '-u', 'origin', 'master');
    git(dir, 'clone', '--quiet', remote, site);

    const config = new Config({ DEV_LOGIN: '1' });
    db = new Db(':memory:', []);
    db.createUser({ email: ADMIN, name: 'Åsa <Admin>', role: 'admin' });
    db.createUser({ email: USER, name: 'User', role: 'user' });
    const content = ['pages', 'images', 'results'].map((name) => path.join(site, 'content', name));
    repo = new ContentRepo(site, 'master', content, { afterCommitMs: 3_600_000, intervalMs: 3_600_000 }); // prettier-ignore
    app = new App(
      config,
      db,
      new PageStore(content[0]!),
      new ImageStore(content[1]!),
      new ResultsStore(content[2]!),
      new LoginThrottle({ baseDelayMs: 0 }),
      repo,
    );
  });

  afterEach(async () => {
    await repo.stop();
    db.close();
    vi.restoreAllMocks();
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('commits a saved page under the editor’s name and pushes it', async () => {
    await write(site, 'server/code.ts', 'changed by hand\n');
    await write(site, 'server/staged.ts', 'staged by hand\n');
    git(site, 'add', 'server/staged.ts');
    await write(site, 'content/pages/half.md.1.tmp', 'half');
    const admin = await agentFor(ADMIN);
    await admin.put('/api/pages/rules').send(body('new')).expect(200);
    await committed('Edit page rules');

    expect(git(site, 'show', '--format=', '--name-only', 'HEAD')).toBe('content/pages/rules.md');
    expect(git(site, 'log', '-1', '--format=%an|%ae')).toMatch(
      /^Åsa Admin\|user-\d+@ubgf\.invalid$/,
    );
    expect(git(site, 'log', '-1', '--format=%B%an%ae%cn%ce')).not.toContain('example.com');
    expect((await repo.status()).pending).toBe(1);

    await repo.sync();
    expect(subjects(remote)[0]).toBe('Edit page rules');
    expect(await repo.status()).toMatchObject({ enabled: true, ok: true, pending: 0, error: null });
  });

  it('commits images, deletions and results, but not previews or refused requests', async () => {
    const admin = await agentFor(ADMIN);
    await admin
      .post('/api/images?name=Bild.png')
      .set('Content-Type', 'image/png')
      .send(PNG)
      .expect(201);
    await committed('Add image');
    await admin.delete('/api/images/bild.png').expect(204);
    await committed('Delete image bild.png');
    await admin.delete('/api/pages/other').expect(204);
    await committed('Delete page other');
    await admin.post('/api/results/players').send({ name: 'Bo', startRating: 1500 }).expect(201);
    await committed('Add player');
    expect(git(site, 'ls-files', 'content/results')).toContain('players.json');

    const before = subjects(site).length;
    await admin.post('/api/preview').send({ markdown: 'x' }).expect(200);
    await admin.put('/api/pages/Bad_Name').send(body('x')).expect(400);
    const user = await agentFor(USER);
    await user.put('/api/pages/rules').send(body('x')).expect(403);
    await repo.sync();
    expect(subjects(site)).toHaveLength(before);
    expect(git(remote, 'rev-parse', 'master')).toBe(git(site, 'rev-parse', 'HEAD'));
  });

  it('merges what others push, content and code', async () => {
    await develop('content/pages/other.md', 'from a developer\n');
    await develop('server/code.ts', 'two\n');
    await write(site, 'content/pages/rules.md', 'from the site\n');
    await repo.sync();

    expect((await repo.status()).error).toBeNull();
    for (const root of [site, developer]) {
      git(developer, 'pull', '--quiet');
      expect(await read(root, 'content/pages/other.md')).toBe('from a developer\n');
      expect(await read(root, 'content/pages/rules.md')).toBe('from the site\n');
      expect(await read(root, 'server/code.ts')).toBe('two\n');
    }
  });

  it('leaves the live page alone on a conflict, and keeps committing', async () => {
    await develop('content/pages/rules.md', 'theirs\n');
    await write(site, 'content/pages/rules.md', 'ours\n');
    await repo.sync();

    expect(await read(site, 'content/pages/rules.md')).toBe('ours\n');
    expect(await repo.status()).toMatchObject({ ok: false, pending: 1 });
    expect((await repo.status()).error).toContain('både här och på GitHub');
    expect(subjects(remote)[0]).toBe('Change content/pages/rules.md');

    const admin = await agentFor(ADMIN);
    await admin.put('/api/pages/other').send(body('later')).expect(200);
    await committed('Edit page other');

    // Resolved by hand, as the deployment guide describes.
    git(site, 'merge', '--quiet', '-X', 'ours', 'origin/master');
    await repo.sync();
    expect(await repo.status()).toMatchObject({ ok: true, pending: 0 });
  });

  it('keeps edits while GitHub cannot be reached and pushes them afterwards', async () => {
    await fs.rename(remote, `${remote}.away`);
    const admin = await agentFor(ADMIN);
    await admin.put('/api/pages/rules').send(body('offline')).expect(200);
    await committed('Edit page rules');
    await repo.sync();
    const status = (await admin.get('/api/content-sync').expect(200)).body;
    expect(status).toMatchObject({ enabled: true, ok: false, pending: 1 });
    expect(status.error).not.toContain(dir);

    await fs.rename(`${remote}.away`, remote);
    await repo.sync();
    expect(subjects(remote)[0]).toBe('Edit page rules');
    expect((await repo.status()).ok).toBe(true);
  });

  it('commits nothing on another branch', async () => {
    git(site, 'checkout', '--quiet', '-b', 'elsewhere');
    await write(site, 'content/pages/rules.md', 'x\n');
    await repo.sync();
    expect((await repo.status()).error).toContain('master');
    expect(git(site, 'log', '-1', '--format=%s')).toBe('Start');
  });

  it('shows the status to administrators only', async () => {
    await request(app.express).get('/api/content-sync').expect(401);
    await (await agentFor(USER)).get('/api/content-sync').expect(403);
  });

  it('never puts an email address or a line break in the author', () => {
    expect(ContentRepo.identity({ id: 3, name: 'bo@example.com' }).name).toBe('Användare 3');
    expect(ContentRepo.identity({ id: 3, name: ' <> ' }).name).toBe('Användare 3');
    expect(ContentRepo.identity({ id: 3, name: 'Bo\nBerg <x>' }).name).toBe('Bo Berg x');
  });

  it('describes a request by what it changed', () => {
    expect(ContentRepo.describe('PUT', '/api/pages/a/b')).toBe('Edit page a/b');
    expect(ContentRepo.describe('DELETE', '/api/results/players/Bo%20Berg')).toBe(
      'Delete player Bo Berg',
    );
    expect(ContentRepo.describe('POST', '/api/results/rebuild')).toBe('Recompute the results');
  });

  it('is off by default and refuses content outside the repository', () => {
    expect(new Config({}).contentGitBranch).toBeNull();
    expect(new Config({ CONTENT_GIT_SYNC: '1' }).contentGitBranch).toBe('master');
    expect(() => new Config({ CONTENT_GIT_SYNC: '1', PAGES_DIR: '/var/lib/ubgf/pages' })).toThrow(
      'outside the repository',
    );
    expect(() => new Config({ PAGES_DIR: '/var/lib/ubgf/pages' })).not.toThrow();
  });
});
