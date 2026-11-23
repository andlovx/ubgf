import { useEffect, useState, type FormEvent } from 'react';
import { api, type Role, type Settings, type User } from './api';
import { useSession } from './session';

function SettingsForm() {
  const { settings, pages, refresh } = useSession();
  const [values, setValues] = useState<Settings>(settings);
  const [status, setStatus] = useState<string | null>(null);

  const set = (key: keyof Settings) => (event: { target: { value: string } }) =>
    setValues({ ...values, [key]: event.target.value });

  async function save(event: FormEvent) {
    event.preventDefault();
    try {
      await api.saveSettings(values);
      await refresh();
      setStatus('Saved.');
    } catch (err) {
      setStatus((err as Error).message);
    }
  }

  return (
    <form onSubmit={(event) => void save(event)}>
      <h2>Settings</h2>
      <label>
        Site title
        <input value={values.site_title} onChange={set('site_title')} required />
      </label>
      <label>
        Tagline
        <input value={values.site_tagline} onChange={set('site_tagline')} />
      </label>
      <label>
        Home page
        <select value={values.home_page} onChange={set('home_page')}>
          {!pages.some((page) => page.slug === values.home_page) && (
            <option value={values.home_page}>{values.home_page} (missing)</option>
          )}
          {pages.map((page) => (
            <option key={page.slug} value={page.slug}>
              {page.title} ({page.slug})
            </option>
          ))}
        </select>
      </label>
      <div className="actions">
        <button type="submit" className="primary">
          Save settings
        </button>
        {status && <span>{status}</span>}
      </div>
    </form>
  );
}

function Users() {
  const { user: me } = useSession();
  const [users, setUsers] = useState<User[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.users().then(setUsers, (err: unknown) => setError((err as Error).message));
  }, []);

  async function setRole(id: number, role: Role) {
    try {
      const updated = await api.setRole(id, role);
      setUsers((current) => current.map((user) => (user.id === id ? updated : user)));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <section>
      <h2>Users</h2>
      {error && <p className="status error">{error}</p>}
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Email</th>
            <th>Role</th>
          </tr>
        </thead>
        <tbody>
          {users.map((user) => (
            <tr key={user.id}>
              <td>{user.name}</td>
              <td>{user.email ?? '—'}</td>
              <td>
                <select
                  value={user.role}
                  disabled={user.id === me?.id}
                  onChange={(event) => void setRole(user.id, event.target.value as Role)}
                  aria-label={`Role for ${user.name}`}
                >
                  <option value="user">user</option>
                  <option value="admin">admin</option>
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function Admin() {
  return (
    <div className="admin">
      <h1>Administration</h1>
      <SettingsForm />
      <Users />
    </div>
  );
}
