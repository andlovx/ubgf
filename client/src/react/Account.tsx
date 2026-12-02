import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import { Link, Navigate, useParams } from 'react-router-dom';
import { AccountDetails } from './AccountDetails';
import { AccountPassword } from './AccountPassword';
import { Login } from './Login';
import { Page } from './Page';
import { useSession } from './session';

/** The tabs, each with its own address under /konto. */
const TABS = [
  { slug: 'uppgifter', label: 'Uppgifter' },
  { slug: 'losenord', label: 'Lösenord' },
] as const;

/** The logged-in user's own account, as tabs like the Admin page: their details, and their password. */
export function Account() {
  const { user } = useSession();
  const { '*': slug = '' } = useParams();
  if (!user) return <Login message="Logga in för att se ditt konto." />;
  const tab = TABS.find((entry) => entry.slug === slug);
  if (!tab) return <Navigate to="/konto/uppgifter" replace />;

  return (
    <Page>
      <Typography variant="h1" sx={{ mb: 2 }}>
        Mitt konto
      </Typography>
      <Tabs
        value={tab.slug}
        aria-label="Delar av ditt konto"
        sx={{ mb: 3, borderBottom: 1, borderColor: 'divider' }}
      >
        {TABS.map((entry) => (
          <Tab
            key={entry.slug}
            value={entry.slug}
            component={Link}
            to={`/konto/${entry.slug}`}
            label={entry.label}
          />
        ))}
      </Tabs>
      {tab.slug === 'uppgifter' ? <AccountDetails /> : <AccountPassword />}
    </Page>
  );
}
