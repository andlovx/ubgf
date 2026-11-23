import type { Role, User } from './Db.js';

/**
 * Who may manage whom. There are three roles:
 *
 * - `root`: a supervisor listed in `SUPER_USERS` in `.env`. Manages users and administrators.
 * - `admin`: manages users, pages and settings.
 * - `user`: a member who can read members' pages.
 */
export class Roles {
  /** Administrators and the root user: may edit pages and settings and open the admin area. */
  static isAdmin(user: Pick<User, 'role'> | undefined): boolean {
    return user?.role === 'admin' || user?.role === 'root';
  }

  /** Whether `actor` may edit or remove the account `target`. Nobody manages the root user. */
  static canManage(actor: Pick<User, 'role'>, target: Pick<User, 'role'>): boolean {
    if (actor.role === 'root') return target.role !== 'root';
    if (actor.role === 'admin') return target.role === 'user';
    return false;
  }

  /** Whether `actor` may give an account the role `role`. `root` is never assignable. */
  static canAssign(actor: Pick<User, 'role'>, role: Role): boolean {
    if (actor.role === 'root') return role === 'user' || role === 'admin';
    if (actor.role === 'admin') return role === 'user';
    return false;
  }
}
