// Response and request shapes of the server's API, mirrored by hand.

/** `root` is a supervisor listed in the server's `SUPER_USERS`; it cannot be assigned. */
export type Role = 'user' | 'admin' | 'root';
export type Visibility = 'public' | 'users' | 'admins';

export interface User {
  id: number;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: Role;
  lastLoginAt: string | null;
  /** Whether the user can log in with a password. */
  hasPassword: boolean;
}

export interface UserInput {
  name: string;
  email: string;
  role: Exclude<Role, 'root'>;
}

export interface Me {
  user: User | null;
  providers: string[];
}

export interface Settings {
  site_title: string;
  site_tagline: string;
  home_page: string;
  /** Slugs of the pages in the header's main menu, in order, comma-separated. */
  main_menu: string;
}

export interface PageSummary {
  slug: string;
  title: string;
  visibility: Visibility;
  updatedAt: string;
}

export interface RenderedPage extends PageSummary {
  html: string;
}

export interface PageSourceDocument extends PageSummary {
  markdown: string;
}

/** An image uploaded in the page editor. `url` is what goes into the page's Markdown. */
export interface UploadedImage {
  name: string;
  url: string;
  size: number;
  updatedAt: string;
}

export interface PageInput {
  title: string;
  visibility: Visibility;
  markdown: string;
}
