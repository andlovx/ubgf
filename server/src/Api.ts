import express, { Router, type Request, type RequestHandler, type Response } from 'express';
import { Auth } from './Auth.js';
import { ImageStore } from './ImageStore.js';
import { Db, type Application, type Settings, type User, type UserInput } from './Db.js';
import { PageAccess } from './PageAccess.js';
import { PageFile, type PageSource } from './PageFile.js';
import { PageStore, type Page } from './PageStore.js';
import type { PasswordResult, Passwords } from './Passwords.js';
import type { Signups } from './Signups.js';
import { Roles } from './Roles.js';

const MAX_MARKDOWN_LENGTH = 1_000_000;

/** Every `/api/*` route. Mount `router` under `/api`. */
export class Api {
  readonly router = Router();

  constructor(
    private readonly db: Db,
    private readonly pages: PageStore,
    private readonly images: ImageStore,
    private readonly passwords: Passwords,
    private readonly signups: Signups,
    private readonly providers: string[],
  ) {
    const { router } = this;
    const admin = Auth.requireAdmin;
    router.use(express.json({ limit: '2mb' }));

    router.get('/me', this.getMe);
    router.patch('/me', Auth.requireUser, this.patchMe);
    router.put('/me/password', Auth.requireUser, this.putMyPassword);
    router.post('/signup', this.postSignup);

    router.get('/settings', this.getSettings);
    router.put('/settings', admin, this.putSettings);

    router.get('/pages', this.listPages);
    // A slug may contain one slash (a page in a sub directory), hence the wildcards.
    router.get('/pages/*slug', this.getPage);
    router.get('/page-sources/*slug', admin, this.getPageSource);
    router.put('/pages/*slug', admin, this.putPage);
    router.delete('/pages/*slug', admin, this.deletePage);
    router.post('/preview', admin, this.preview);

    router.get('/images', admin, this.listImages);
    // The file itself is the request body; its original name is in the query.
    const upload = express.raw({ type: () => true, limit: ImageStore.MAX_BYTES });
    router.post('/images', admin, upload, this.uploadImage);
    router.delete('/images/:name', admin, this.deleteImage);

    router.get('/users', admin, this.listUsers);
    router.post('/users', admin, this.createUser);
    router.patch('/users/:id', admin, this.patchUser);
    router.delete('/users/:id', admin, this.deleteUser);
    router.put('/users/:id/password', admin, this.putUserPassword);

    router.get('/applications', admin, this.listApplications);
    router.post('/applications/:id/approve', admin, this.approveApplication);
    router.delete('/applications/:id', admin, this.rejectApplication);
    router.delete('/users/:id/password', admin, this.deleteUserPassword);

    router.use((_req, res) => {
      res.status(404).json({ error: 'Hittades inte' });
    });
  }

  private static publicUser(user: User) {
    // Never the password hash: only whether there is one.
    const { id, name, email, avatarUrl, role, lastLoginAt, hasPassword } = user;
    return { id, name, email, avatarUrl, role, lastLoginAt, hasPassword };
  }

  private static pageSummary(page: Page) {
    const { slug, title, visibility, updatedAt, redirect } = page;
    return { slug, title, visibility, updatedAt, ...(redirect ? { redirect } : {}) };
  }

  /** Returns an error message, or the validated page source. */
  private static parsePageBody(body: unknown): PageSource | string {
    const { title, visibility, markdown, redirect } = (body ?? {}) as Record<string, unknown>;
    if (typeof title !== 'string' || !title.trim() || title.length > 200) {
      return 'Titeln får inte vara tom och får vara högst 200 tecken';
    }
    if (!PageAccess.isVisibility(visibility))
      return 'Synligheten måste vara public, users eller admins';
    if (typeof markdown !== 'string' || markdown.length > MAX_MARKDOWN_LENGTH) {
      return 'Texten får vara högst 1 000 000 tecken';
    }
    // An empty or missing address means the page is shown as usual.
    const address = typeof redirect === 'string' ? redirect.trim() : '';
    if (redirect !== undefined && redirect !== null && typeof redirect !== 'string') {
      return 'Vidarekopplingen måste vara en adress';
    }
    if (address && !PageFile.isRedirect(address)) {
      return 'Vidarekopplingen måste vara en fullständig adress som börjar med http:// eller https://';
    }
    return { title: title.trim(), visibility, markdown, ...(address ? { redirect: address } : {}) };
  }

  private readonly getMe: RequestHandler = (req, res) => {
    res.json({
      user: req.user ? Api.publicUser(req.user) : null,
      providers: this.providers,
      signupOpen: this.signups.isOpen(),
      // Administrators are not told by email, so the header shows how many applications wait.
      ...(Roles.isAdmin(req.user) ? { applications: this.db.countApplications() } : {}),
    });
  };

  // --- settings -----------------------------------------------------------

  private readonly getSettings: RequestHandler = (_req, res) => {
    res.json(this.db.getSettings());
  };

  private readonly putSettings: RequestHandler = (req, res) => {
    const values: Partial<Settings> = {};
    for (const [key, value] of Object.entries((req.body ?? {}) as Record<string, unknown>)) {
      if (!Db.isSettingKey(key)) {
        res.status(400).json({ error: `Okänd inställning: ${key}` });
        return;
      }
      if (typeof value !== 'string' || value.length > 500) {
        res.status(400).json({ error: `${key} måste vara en text på högst 500 tecken` });
        return;
      }
      values[key] = value;
    }
    this.db.setSettings(values);
    res.json(this.db.getSettings());
  };

  // --- pages --------------------------------------------------------------

  /** The slug from a `*slug` route, whose parts arrive as a list. */
  private static slugOf(req: { params: Record<string, unknown> }): string {
    const { slug } = req.params;
    return Array.isArray(slug) ? slug.join('/') : String(slug);
  }

  private readonly listPages: RequestHandler = async (req, res) => {
    const all = await this.pages.list();
    res.json(
      all.filter((page) => PageAccess.canView(page.visibility, req.user)).map(Api.pageSummary),
    );
  };

  private readonly getPage: RequestHandler = async (req, res) => {
    const page = await this.pages.get(Api.slugOf(req));
    if (page && PageAccess.canView(page.visibility, req.user)) {
      res.json({ ...Api.pageSummary(page), html: page.html });
    } else if (page?.visibility === 'users') {
      // Members-only pages ask visitors to log in; drafts stay indistinguishable from missing.
      res.status(401).json({ error: 'Inloggning krävs' });
    } else {
      res.status(404).json({ error: 'Sidan hittades inte' });
    }
  };

  private readonly getPageSource: RequestHandler = async (req, res) => {
    const page = await this.pages.get(Api.slugOf(req));
    if (!page) {
      res.status(404).json({ error: 'Sidan hittades inte' });
      return;
    }
    res.json({ ...Api.pageSummary(page), markdown: page.markdown });
  };

  private readonly putPage: RequestHandler = async (req, res) => {
    const slug = Api.slugOf(req);
    if (!PageStore.isValidSlug(slug)) {
      res.status(400).json({
        error:
          'Adressnamnet får bara innehålla små bokstäver (a–z), siffror och enkla bindestreck, med högst en undermapp (mapp/sida)',
      });
      return;
    }
    const source = Api.parsePageBody(req.body);
    if (typeof source === 'string') {
      res.status(400).json({ error: source });
      return;
    }
    const page = await this.pages.save(slug, source);
    res.json({ ...Api.pageSummary(page), html: page.html });
  };

  private readonly deletePage: RequestHandler = async (req, res) => {
    if (await this.pages.delete(Api.slugOf(req))) res.status(204).end();
    else res.status(404).json({ error: 'Sidan hittades inte' });
  };

  private readonly preview: RequestHandler = (req, res) => {
    const markdown = (req.body as { markdown?: unknown } | undefined)?.markdown;
    if (typeof markdown !== 'string' || markdown.length > MAX_MARKDOWN_LENGTH) {
      res.status(400).json({ error: 'Texten saknas eller är för lång' });
      return;
    }
    res.json({ html: this.pages.renderer.render(markdown) });
  };

  // --- images -------------------------------------------------------------

  private readonly listImages: RequestHandler = async (_req, res) => {
    res.json(await this.images.list());
  };

  private readonly uploadImage: RequestHandler = async (req, res) => {
    const data: unknown = req.body;
    const name = typeof req.query.name === 'string' ? req.query.name : '';
    const image = Buffer.isBuffer(data) ? await this.images.save(name, data) : undefined;
    if (!image) {
      res
        .status(400)
        .json({ error: 'Filen måste vara en bild i formatet PNG, JPEG, GIF eller WebP' });
      return;
    }
    res.status(201).json(image);
  };

  private readonly deleteImage: RequestHandler = async (req, res) => {
    if (await this.images.delete(String(req.params.name))) res.status(204).end();
    else res.status(404).json({ error: 'Bilden hittades inte' });
  };

  // --- users --------------------------------------------------------------

  private readonly listUsers: RequestHandler = (_req, res) => {
    res.json(this.db.listUsers().map(Api.publicUser));
  };

  private readonly createUser: RequestHandler = (req, res) => {
    const input = this.parseUserBody(req.body, req.user!, true);
    if (typeof input === 'string') {
      res.status(400).json({ error: input });
      return;
    }
    if (this.emailTaken(input.email!)) {
      res.status(409).json({ error: 'Det finns redan en användare med den e-postadressen' });
      return;
    }
    res.status(201).json(Api.publicUser(this.db.createUser(input as UserInput)));
  };

  private readonly patchUser: RequestHandler = (req, res) => {
    const target = this.db.getUser(Number(req.params.id));
    if (!target) {
      res.status(404).json({ error: 'Användaren hittades inte' });
      return;
    }
    if (!Roles.canManage(req.user!, target)) {
      res.status(403).json({ error: 'Du har inte behörighet att ändra den här användaren' });
      return;
    }
    const changes = this.parseUserBody(req.body, req.user!, false);
    if (typeof changes === 'string') {
      res.status(400).json({ error: changes });
      return;
    }
    if (changes.email && changes.email !== target.email && this.emailTaken(changes.email)) {
      res.status(409).json({ error: 'Det finns redan en användare med den e-postadressen' });
      return;
    }
    res.json(Api.publicUser(this.db.updateUser(target.id, changes)!));
  };

  private readonly deleteUser: RequestHandler = (req, res) => {
    const target = this.db.getUser(Number(req.params.id));
    if (!target) {
      res.status(404).json({ error: 'Användaren hittades inte' });
      return;
    }
    if (!Roles.canManage(req.user!, target)) {
      res.status(403).json({ error: 'Du har inte behörighet att ta bort den här användaren' });
      return;
    }
    this.db.deleteUser(target.id);
    res.status(204).end();
  };

  // --- applications for membership ---------------------------------------

  private readonly postSignup: RequestHandler = async (req, res) => {
    const result = await this.signups.apply(req.body ?? {}, req.ip ?? 'unknown');
    if (!result.ok) res.status(result.status).json({ error: result.error });
    else res.status(202).end();
  };

  private static publicApplication(application: Application) {
    const { note, createdAt } = application;
    return { ...Api.publicUser(application), note, createdAt };
  }

  private readonly listApplications: RequestHandler = (_req, res) => {
    res.json(this.db.listApplications().map(Api.publicApplication));
  };

  /** The waiting application an administrator acts on, or undefined after answering why not. */
  private application(req: Request, res: Response): Application | undefined {
    const id = Number(req.params.id);
    const application = this.db.listApplications().find((entry) => entry.id === id);
    if (!application) res.status(404).json({ error: 'Ansökan hittades inte' });
    return application;
  }

  private readonly approveApplication: RequestHandler = (req, res) => {
    const application = this.application(req, res);
    if (!application) return;
    res.json(Api.publicUser(this.db.approveApplication(application.id)!));
  };

  private readonly rejectApplication: RequestHandler = (req, res) => {
    const application = this.application(req, res);
    if (!application) return;
    this.db.deleteUser(application.id);
    res.status(204).end();
  };

  /**
   * A user changes their own name or email address. A new address needs the
   * current password: logins match on the address, so with a password the
   * user can always log in with the new one, and a session left open cannot be
   * used to take over the account. Root users' name and address come from
   * SUPER_USERS, so they cannot be changed here.
   */
  private readonly patchMe: RequestHandler = async (req, res) => {
    const user = req.user!;
    const { name, email, currentPassword } = (req.body ?? {}) as Record<string, unknown>;
    if (user.role === 'root') {
      res.status(403).json({
        error:
          'Namn och e-postadress för huvudadministratörer bestäms i serverns inställningar (SUPER_USERS).',
      });
      return;
    }
    const changes: Partial<UserInput> = {};
    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim() || name.length > 200) {
        res.status(400).json({ error: 'Namnet får inte vara tomt och får vara högst 200 tecken' });
        return;
      }
      changes.name = name.trim();
    }
    if (email !== undefined) {
      const address = typeof email === 'string' ? email.trim().toLowerCase() : '';
      if (!Db.isValidEmail(address)) {
        res.status(400).json({ error: 'Ange en giltig e-postadress' });
        return;
      }
      if (address !== user.email) {
        if (!user.hasPassword) {
          res.status(400).json({
            error:
              'Skapa ett lösenord innan du byter e-postadress, så att du kan logga in med den nya.',
          });
          return;
        }
        const confirmed = await this.passwords.confirm(
          user,
          typeof currentPassword === 'string' ? currentPassword : undefined,
          req.ip ?? 'unknown',
        );
        if (!confirmed.ok) {
          Api.refuse(res, confirmed);
          return;
        }
        if (this.emailTaken(address)) {
          res.status(409).json({ error: 'Den e-postadressen kan inte användas.' });
          return;
        }
        changes.email = address;
      }
    }
    res.json(Api.publicUser(this.db.updateUser(user.id, changes)!));
  };

  // --- passwords ----------------------------------------------------------

  /** Answers a failed password operation, with Retry-After when the throttle says to wait. */
  private static refuse(res: Response, result: PasswordResult & { ok: false }): void {
    if (result.retryAfter) res.setHeader('Retry-After', String(result.retryAfter));
    res.status(result.status).json({ error: result.error });
  }

  private readonly putMyPassword: RequestHandler = async (req, res) => {
    const { currentPassword, newPassword } = (req.body ?? {}) as Record<string, unknown>;
    if (typeof newPassword !== 'string') {
      res.status(400).json({ error: 'Ange ett nytt lösenord.' });
      return;
    }
    const current = typeof currentPassword === 'string' ? currentPassword : undefined;
    const result = await this.passwords.change(
      req.user!,
      current,
      newPassword,
      req.ip ?? 'unknown',
    );
    if (!result.ok) Api.refuse(res, result);
    else res.status(204).end();
  };

  /** The user an administrator wants to manage, or undefined after answering why not. */
  private managedUser(req: Request, res: Response): User | undefined {
    const target = this.db.getUser(Number(req.params.id));
    if (!target) {
      res.status(404).json({ error: 'Användaren hittades inte' });
      return undefined;
    }
    if (!Roles.canManage(req.user!, target)) {
      res.status(403).json({ error: 'Du har inte behörighet att ändra den här användaren' });
      return undefined;
    }
    return target;
  }

  private readonly putUserPassword: RequestHandler = async (req, res) => {
    const target = this.managedUser(req, res);
    if (!target) return;
    const password = (req.body as { password?: unknown } | undefined)?.password;
    if (typeof password !== 'string') {
      res.status(400).json({ error: 'Ange ett lösenord.' });
      return;
    }
    const result = await this.passwords.set(target, password);
    if (!result.ok) Api.refuse(res, result);
    else res.json(Api.publicUser(this.db.getUser(target.id)!));
  };

  private readonly deleteUserPassword: RequestHandler = async (req, res) => {
    const target = this.managedUser(req, res);
    if (!target) return;
    await this.passwords.set(target, null);
    res.json(Api.publicUser(this.db.getUser(target.id)!));
  };

  /** The root user's address counts as taken even before root has logged in. */
  private emailTaken(email: string): boolean {
    return this.db.isRoot(email) || this.db.getUserByEmail(email) !== undefined;
  }

  /**
   * Returns an error message, or the validated fields. With `complete`, every
   * field is required (creating); otherwise only the given ones are checked.
   */
  private parseUserBody(
    body: unknown,
    actor: User,
    complete: boolean,
  ): Partial<UserInput> | string {
    const { email, name, role } = (body ?? {}) as Record<string, unknown>;
    const result: Partial<UserInput> = {};

    if (email !== undefined || complete) {
      if (typeof email !== 'string' || !Db.isValidEmail(email.trim())) {
        return 'Ange en giltig e-postadress';
      }
      result.email = email.trim().toLowerCase();
    }
    if (name !== undefined || complete) {
      if (typeof name !== 'string' || !name.trim() || name.length > 200) {
        return 'Namnet får inte vara tomt och får vara högst 200 tecken';
      }
      result.name = name.trim();
    }
    if (role !== undefined || complete) {
      if (role !== 'user' && role !== 'admin') return 'Rollen måste vara user eller admin';
      if (!Roles.canAssign(actor, role)) return 'Du har inte behörighet att ge den rollen';
      result.role = role;
    }
    return result;
  }
}
