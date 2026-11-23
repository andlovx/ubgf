import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, type Visibility } from './api';
import { useSession } from './session';

const VISIBILITY_LABELS: Record<Visibility, string> = {
  public: 'Public: everyone',
  users: 'Users: logged-in users only',
  admins: 'Admins: draft, administrators only',
};

/** Edits the page `slug`, or creates a new page when no slug is given. */
export function PageEditor({ slug }: { slug?: string }) {
  const { settings, refresh } = useSession();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [newSlug, setNewSlug] = useState(searchParams.get('slug') ?? '');
  const [title, setTitle] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('admins');
  const [markdown, setMarkdown] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(slug !== undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (slug === undefined) return;
    let cancelled = false;
    api.pageSource(slug).then(
      (page) => {
        if (cancelled) return;
        setTitle(page.title);
        setVisibility(page.visibility);
        setMarkdown(page.markdown);
        setLoading(false);
      },
      (err: unknown) => {
        if (cancelled) return;
        setError((err as Error).message);
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const targetSlug = slug ?? newSlug.trim();
  const pagePath = targetSlug === settings.home_page ? '/' : `/p/${targetSlug}`;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      await api.savePage(targetSlug, { title, visibility, markdown });
      await refresh();
      navigate(pagePath);
    });
  }

  function remove() {
    if (!slug || !window.confirm(`Delete the page “${title}”? This cannot be undone.`)) return;
    void run(async () => {
      await api.deletePage(slug);
      await refresh();
      navigate('/');
    });
  }

  function showPreview() {
    void run(async () => setPreview((await api.preview(markdown)).html));
  }

  if (loading) return <p className="status">Loading…</p>;

  return (
    <form className="editor" onSubmit={save}>
      <h1>{slug ? `Edit “${slug}”` : 'New page'}</h1>
      {error && <p className="status error">{error}</p>}

      {!slug && (
        <label>
          Slug
          <input
            value={newSlug}
            onChange={(event) => setNewSlug(event.target.value)}
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            title="Lower-case letters, digits and single hyphens"
            placeholder="about-us"
            required
          />
        </label>
      )}
      <label>
        Title
        <input value={title} onChange={(event) => setTitle(event.target.value)} required />
      </label>
      <label>
        Visibility
        <select
          value={visibility}
          onChange={(event) => setVisibility(event.target.value as Visibility)}
        >
          {Object.entries(VISIBILITY_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Markdown
        <textarea
          value={markdown}
          onChange={(event) => setMarkdown(event.target.value)}
          rows={20}
          spellCheck
        />
      </label>

      <div className="actions">
        <button type="submit" className="primary" disabled={busy}>
          Save
        </button>
        <button type="button" onClick={showPreview} disabled={busy}>
          Preview
        </button>
        <button type="button" onClick={() => navigate(slug ? pagePath : '/')} disabled={busy}>
          Cancel
        </button>
        {slug && (
          <button type="button" className="danger" onClick={remove} disabled={busy}>
            Delete
          </button>
        )}
      </div>

      {preview !== null && (
        <section className="preview">
          <h2>Preview</h2>
          <div className="markdown" dangerouslySetInnerHTML={{ __html: preview }} />
        </section>
      )}
    </form>
  );
}
