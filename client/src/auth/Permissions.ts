import type { Role, User } from '../api/types';

/**
 * Who may manage whom, mirroring `server/src/Roles.ts`. The server enforces
 * these rules; the client uses them only to decide which controls to show.
 */
export class Permissions {
  /** Administrators and the root user: may edit pages and settings and open the admin area. */
  static isAdmin(user: Pick<User, 'role'> | null | undefined): boolean {
    return user?.role === 'admin' || user?.role === 'root';
  }

  /** Whether `actor` may edit or remove the account `target`. Nobody manages the root user. */
  static canManage(actor: Pick<User, 'role'>, target: Pick<User, 'role'>): boolean {
    if (actor.role === 'root') return target.role !== 'root';
    if (actor.role === 'admin') return target.role === 'user';
    return false;
  }

  /** The roles `actor` may give to an account. */
  static assignableRoles(actor: Pick<User, 'role'>): Exclude<Role, 'root'>[] {
    if (actor.role === 'root') return ['user', 'admin'];
    if (actor.role === 'admin') return ['user'];
    return [];
  }
}
