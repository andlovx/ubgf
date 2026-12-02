import { ApiError } from './ApiError';
import type {
  Application,
  SignupInput,
  Me,
  PageInput,
  PageSourceDocument,
  PageSummary,
  RenderedPage,
  Settings,
  UploadedImage,
  User,
  UserInput,
} from './types';

/** Typed wrapper around every server endpoint. */
export class ApiClient {
  me(): Promise<Me> {
    return this.call('GET', '/api/me');
  }

  logout(): Promise<void> {
    return this.call('POST', '/auth/logout');
  }

  /** Logs in with an email address and password; the server answers after a short pause. */
  passwordLogin(email: string, password: string): Promise<void> {
    return this.call('POST', '/auth/password', { email, password });
  }

  /** Changes the logged-in user's own name or email address; a new address needs the current password. */
  updateMe(changes: { name?: string; email?: string; currentPassword?: string }): Promise<User> {
    return this.call('PATCH', '/api/me', changes);
  }

  /** Sets the logged-in user's own password; the current one is needed when there is one. */
  changePassword(newPassword: string, currentPassword?: string): Promise<void> {
    return this.call('PUT', '/api/me/password', { newPassword, currentPassword });
  }

  /** Sets the password of a user the administrator manages. */
  setUserPassword(id: number, password: string): Promise<User> {
    return this.call('PUT', `/api/users/${id}/password`, { password });
  }

  removeUserPassword(id: number): Promise<User> {
    return this.call('DELETE', `/api/users/${id}/password`);
  }

  /** Applies for membership. The answer is the same whether or not the address was free. */
  signup(input: SignupInput): Promise<void> {
    return this.call('POST', '/api/signup', input);
  }

  applications(): Promise<Application[]> {
    return this.call('GET', '/api/applications');
  }

  approveApplication(id: number): Promise<User> {
    return this.call('POST', `/api/applications/${id}/approve`);
  }

  rejectApplication(id: number): Promise<void> {
    return this.call('DELETE', `/api/applications/${id}`);
  }

  devLogin(email: string): Promise<{ user: User }> {
    return this.call('POST', '/auth/dev', { email });
  }

  settings(): Promise<Settings> {
    return this.call('GET', '/api/settings');
  }

  saveSettings(values: Partial<Settings>): Promise<Settings> {
    return this.call('PUT', '/api/settings', values);
  }

  pages(): Promise<PageSummary[]> {
    return this.call('GET', '/api/pages');
  }

  page(slug: string): Promise<RenderedPage> {
    return this.call('GET', this.pageUrl(slug));
  }

  pageSource(slug: string): Promise<PageSourceDocument> {
    return this.call('GET', `/api/page-sources/${ApiClient.slugPath(slug)}`);
  }

  savePage(slug: string, input: PageInput): Promise<RenderedPage> {
    return this.call('PUT', this.pageUrl(slug), input);
  }

  deletePage(slug: string): Promise<void> {
    return this.call('DELETE', this.pageUrl(slug));
  }

  preview(markdown: string): Promise<{ html: string }> {
    return this.call('POST', '/api/preview', { markdown });
  }

  images(): Promise<UploadedImage[]> {
    return this.call('GET', '/api/images');
  }

  /** Sends the file itself as the request body; the server works out the format. */
  uploadImage(file: File): Promise<UploadedImage> {
    return this.send(`/api/images?name=${encodeURIComponent(file.name)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: file,
    });
  }

  deleteImage(name: string): Promise<void> {
    return this.call('DELETE', `/api/images/${encodeURIComponent(name)}`);
  }

  users(): Promise<User[]> {
    return this.call('GET', '/api/users');
  }

  createUser(input: UserInput): Promise<User> {
    return this.call('POST', '/api/users', input);
  }

  updateUser(id: number, changes: Partial<UserInput>): Promise<User> {
    return this.call('PATCH', `/api/users/${id}`, changes);
  }

  deleteUser(id: number): Promise<void> {
    return this.call('DELETE', `/api/users/${id}`);
  }

  private pageUrl(slug: string): string {
    return `/api/pages/${ApiClient.slugPath(slug)}`;
  }

  /** A slug as part of an address. Its slash, for a page in a sub directory, is kept. */
  private static slugPath(slug: string): string {
    return slug.split('/').map(encodeURIComponent).join('/');
  }

  /** A request with an optional JSON body. */
  private call<T>(method: string, url: string, body?: unknown): Promise<T> {
    return this.send(url, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  private async send<T>(url: string, init: RequestInit): Promise<T> {
    const response = await fetch(url, init);
    if (response.status === 204) return undefined as T;
    const data: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const message = (data as { error?: string } | null)?.error ?? response.statusText;
      throw new ApiError(response.status, message);
    }
    return data as T;
  }
}

/** The client the whole application shares. */
export const api = new ApiClient();
