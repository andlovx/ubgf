import type { User } from './Db.js';
import { Roles } from './Roles.js';

/** Who may read a page. `admins` doubles as the draft state. */
export const VISIBILITIES = ['public', 'users', 'admins'] as const;
export type Visibility = (typeof VISIBILITIES)[number];

/** The read-permission rules for pages. */
export class PageAccess {
  static isVisibility(value: unknown): value is Visibility {
    return VISIBILITIES.includes(value as Visibility);
  }

  /** The single read check: every route that returns page content goes through it. */
  static canView(visibility: Visibility, user: User | undefined): boolean {
    if (visibility === 'public') return true;
    if (visibility === 'users') return user !== undefined;
    return Roles.isAdmin(user);
  }
}
