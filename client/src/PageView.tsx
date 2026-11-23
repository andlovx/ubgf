import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, type RenderedPage } from './api';
import { Login } from './Login';
import { useSession } from './session';

type State =
  | { status: 'loading' }
  | { status: 'ready'; page: RenderedPage }
  | { status: 'error'; code: number; message: string };

export function PageView({ slug }: { slug: string }) {
  const { user } = useSession();
  const [state, setState] = useState<State>({ status: 'loading' });
  const isAdmin = user?.role === 'admin';

  // Depends on the user so a login or logout re-checks access to this page.
  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    api.page(slug).then(
      (page) => !cancelled && setState({ status: 'ready', page }),
      (err: unknown) =>
        !cancelled &&
        setState({
          status: 'error',
          code: err instanceof ApiError ? err.status : 0,
          message: (err as Error).message,
        }),
    );
    return () => {
      cancelled = true;
    };
  }, [slug, user?.id]);

  if (state.status === 'loading') return <p className="status">Loading…</p>;

  if (state.status === 'error') {
    if (state.code === 401) return <Login message="Log in to read this page." />;
    if (state.code === 404) {
      return (
        <p className="status">
          This page does not exist.{' '}
          {isAdmin && <Link to={`/new?slug=${encodeURIComponent(slug)}`}>Create it</Link>}
        </p>
      );
    }
    return <p className="status error">{state.message}</p>;
  }

  const { page } = state;
  return (
    <article>
      {isAdmin && (
        <p className="page-tools">
          <span className="badge">{page.visibility}</span>
          <Link to={`/p/${page.slug}/edit`}>Edit</Link>
        </p>
      )}
      {/* The server sanitizes rendered markdown (renderMarkdown in server/src/pages.ts). */}
      <div className="markdown" dangerouslySetInnerHTML={{ __html: page.html }} />
    </article>
  );
}
