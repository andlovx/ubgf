export type Role = 'user' | 'admin';
export type Visibility = 'public' | 'users' | 'admins';

export interface User {
  id: number;
  name: string;
  email: string | null;
  avatarUrl: string | null;
  role: Role;
}

export interface Me {
  user: User | null;
  providers: string[];
}

export interface Settings {
  site_title: string;
  site_tagline: string;
  home_page: string;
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

export interface PageInput {
  title: string;
  visibility: Visibility;
  markdown: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status === 204) return undefined as T;
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = (data as { error?: string } | null)?.error ?? response.statusText;
    throw new ApiError(response.status, message);
  }
  return data as T;
}

const page = (slug: string) => `/api/pages/${encodeURIComponent(slug)}`;

export const api = {
  me: () => call<Me>('GET', '/api/me'),
  logout: () => call<void>('POST', '/auth/logout'),
  devLogin: (email: string) => call<{ user: User }>('POST', '/auth/dev', { email }),

  settings: () => call<Settings>('GET', '/api/settings'),
  saveSettings: (values: Partial<Settings>) => call<Settings>('PUT', '/api/settings', values),

  pages: () => call<PageSummary[]>('GET', '/api/pages'),
  page: (slug: string) => call<RenderedPage>('GET', page(slug)),
  pageSource: (slug: string) => call<PageSourceDocument>('GET', `${page(slug)}/source`),
  savePage: (slug: string, input: PageInput) => call<RenderedPage>('PUT', page(slug), input),
  deletePage: (slug: string) => call<void>('DELETE', page(slug)),
  preview: (markdown: string) => call<{ html: string }>('POST', '/api/preview', { markdown }),

  users: () => call<User[]>('GET', '/api/users'),
  setRole: (id: number, role: Role) => call<User>('PATCH', `/api/users/${id}`, { role }),
};
