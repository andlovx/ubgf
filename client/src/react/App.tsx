import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import type { ReactNode } from 'react';
import { Route, Routes, useParams } from 'react-router-dom';
import { Permissions } from '../auth/Permissions';
import { Account } from './Account';
import { Admin } from './Admin';
import { Signup } from './Signup';
import { Footer } from './Footer';
import { Header } from './Header';
import { Login } from './Login';
import { Page } from './Page';
import { PageEditor } from './PageEditor';
import { PageView } from './PageView';
import { Snow } from './Snow';
import { SectionsProvider } from './sections';
import { useTown } from './useTown';
import { useSession } from './session';

function AdminOnly({ children }: { children: ReactNode }) {
  const { user } = useSession();
  if (!user) return <Login />;
  if (!Permissions.isAdmin(user)) {
    return (
      <Page>
        <Alert severity="error">Den här delen är endast för administratörer.</Alert>
      </Page>
    );
  }
  return children;
}

function Home() {
  return <PageView slug={useSession().settings.home_page} home />;
}

// A slug may contain a slash (a page in a sub directory), so these routes
// take the whole rest of the address as the slug.

function PageRoute() {
  const { '*': slug = '' } = useParams();
  return <PageView slug={slug} />;
}

function EditRoute() {
  const { '*': slug = '' } = useParams();
  return <PageEditor key={slug} slug={slug} />;
}

function NotFound() {
  return (
    <Page>
      <Alert severity="info">Sidan hittades inte.</Alert>
    </Page>
  );
}

export function App() {
  const { settings } = useSession();
  // Snow falls where the town stands (the home page and the footer's pages), like the
  // silhouette it lands on.
  const town = useTown();
  return (
    // A column at least as tall as the window, so the footer sits at the bottom of short pages.
    <SectionsProvider>
      <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
        <Header />
        {/* Above the sky behind the snow (react/Snow.tsx), so comets pass behind the text. */}
        <Box component="main" sx={{ flex: 1, position: 'relative', zIndex: 1 }}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/p/*" element={<PageRoute />} />
            <Route
              path="/edit/*"
              element={
                <AdminOnly>
                  <EditRoute />
                </AdminOnly>
              }
            />
            <Route
              path="/new"
              element={
                <AdminOnly>
                  <PageEditor />
                </AdminOnly>
              }
            />
            <Route
              path="/admin/*"
              element={
                <AdminOnly>
                  <Admin />
                </AdminOnly>
              }
            />
            <Route path="/login" element={<Login />} />
            <Route path="/konto/*" element={<Account />} />
            <Route path="/registrera" element={<Signup />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Box>
        <Footer />
        {town && settings.snow_enabled === '1' && <Snow />}
      </Box>
    </SectionsProvider>
  );
}
