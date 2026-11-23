import type { ReactNode } from 'react';
import { Link, NavLink, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { api } from './api';
import { Admin } from './Admin';
import { Login } from './Login';
import { PageEditor } from './PageEditor';
import { PageView } from './PageView';
import { useSession } from './session';

function Header() {
  const { user, settings, pages, refresh } = useSession();
  const navigate = useNavigate();

  async function logout() {
    await api.logout();
    await refresh();
    navigate('/');
  }

  return (
    <header className="site-header">
      <div className="brand">
        <Link to="/">{settings.site_title}</Link>
        {settings.site_tagline && <span className="tagline">{settings.site_tagline}</span>}
      </div>
      <nav>
        {pages
          .filter((page) => page.slug !== settings.home_page)
          .map((page) => (
            <NavLink key={page.slug} to={`/p/${page.slug}`}>
              {page.title}
              {page.visibility !== 'public' && <small> ({page.visibility})</small>}
            </NavLink>
          ))}
      </nav>
      <div className="account">
        {user?.role === 'admin' && (
          <>
            <NavLink to="/new">New page</NavLink>
            <NavLink to="/admin">Admin</NavLink>
          </>
        )}
        {user ? (
          <>
            <span className="user">{user.name}</span>
            <button type="button" onClick={() => void logout()}>
              Log out
            </button>
          </>
        ) : (
          <NavLink to="/login">Log in</NavLink>
        )}
      </div>
    </header>
  );
}

function AdminOnly({ children }: { children: ReactNode }) {
  const { user } = useSession();
  if (!user) return <Login />;
  if (user.role !== 'admin') {
    return <p className="status error">This area is for administrators only.</p>;
  }
  return children;
}

function Home() {
  return <PageView slug={useSession().settings.home_page} />;
}

function PageRoute() {
  const { slug = '' } = useParams();
  return <PageView slug={slug} />;
}

function EditRoute() {
  const { slug = '' } = useParams();
  return <PageEditor key={slug} slug={slug} />;
}

export function App() {
  return (
    <>
      <Header />
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/p/:slug" element={<PageRoute />} />
          <Route path="/p/:slug/edit" element={<AdminOnly><EditRoute /></AdminOnly>} />
          <Route path="/new" element={<AdminOnly><PageEditor /></AdminOnly>} />
          <Route path="/admin" element={<AdminOnly><Admin /></AdminOnly>} />
          <Route path="/login" element={<Login />} />
          <Route path="*" element={<p className="status">Page not found.</p>} />
        </Routes>
      </main>
    </>
  );
}
