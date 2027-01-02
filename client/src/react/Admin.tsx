import Alert from '@mui/material/Alert';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import Autocomplete from '@mui/material/Autocomplete';
import Button from '@mui/material/Button';
import FormControlLabel from '@mui/material/FormControlLabel';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { api } from '../api/ApiClient';
import type { Settings } from '../api/types';
import { NewsSections } from '../markdown/NewsSections';
import { Menu } from '../menu/Menu';
import { Applications } from './Applications';
import { ContentSyncAlert } from './ContentSyncAlert';
import { DiagramAdmin } from './DiagramAdmin';
import { LibraryAdmin } from './LibraryAdmin';
import { Page } from './Page';
import { Players } from './Players';
import { SeasonsPanel } from './SeasonsPanel';
import { useSession } from './session';
import { TournamentEditor } from './TournamentEditor';
import { Tournaments } from './Tournaments';
import { Users } from './Users';

function SettingsForm() {
  const { settings, pages, refresh } = useSession();
  const [values, setValues] = useState<Settings>(settings);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  // The years of the news on Arkiv, the latest first: how far back the home page may show them.
  const [years, setYears] = useState<string[]>([]);
  useEffect(() => {
    api.page('arkiv').then(
      (page) => setYears(NewsSections.names(page.html)),
      () => setYears([]),
    );
  }, []);

  const set = (key: keyof Settings) => (event: { target: { value: string } }) =>
    setValues({ ...values, [key]: event.target.value });

  async function save(event: FormEvent) {
    event.preventDefault();
    try {
      await api.saveSettings(values);
      await refresh();
      setStatus({ ok: true, text: 'Sparat.' });
    } catch (err) {
      setStatus({ ok: false, text: (err as Error).message });
    }
  }

  return (
    <Paper variant="outlined" sx={{ p: 3, maxWidth: 640 }}>
      <Stack component="form" spacing={2} onSubmit={(event) => void save(event)}>
        <Typography variant="h2">Inställningar</Typography>
        <TextField
          label="Webbplatsens titel"
          value={values.site_title}
          onChange={set('site_title')}
          required
        />
        <TextField label="Undertitel" value={values.site_tagline} onChange={set('site_tagline')} />
        <TextField select label="Startsida" value={values.home_page} onChange={set('home_page')}>
          {!pages.some((page) => page.slug === values.home_page) && (
            <MenuItem value={values.home_page}>{values.home_page} (saknas)</MenuItem>
          )}
          {/* Pages in sub directories are left out to keep the list short. */}
          {pages
            .filter((page) => !page.slug.includes('/') || page.slug === values.home_page)
            .map((page) => (
              <MenuItem key={page.slug} value={page.slug}>
                {page.title} ({page.slug})
              </MenuItem>
            ))}
        </TextField>
        <TextField
          select
          label="Nyheter på startsidan till och med"
          value={years.includes(values.home_news_until) ? values.home_news_until : ''}
          onChange={set('home_news_until')}
          // The empty value is a choice too: only the latest year.
          slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
          helperText="Startsidan visar nyheterna från det senaste året till och med det här. ”Äldre nyheter →” leder till året före, på Arkiv."
        >
          <MenuItem value="">{years[0] ?? 'Det senaste året'}</MenuItem>
          {years.slice(1).map((year) => (
            <MenuItem key={year} value={year}>
              {year}
            </MenuItem>
          ))}
        </TextField>
        <Autocomplete
          multiple
          options={pages
            // The home page too: it is the link Hem, to the site's root.
            .filter((page) => !page.slug.includes('/'))
            .map((page) => page.slug)}
          getOptionLabel={(slug) => pages.find((page) => page.slug === slug)?.title ?? slug}
          value={Menu.slugs(values.main_menu)}
          onChange={(_event, slugs) => setValues({ ...values, main_menu: slugs.join(',') })}
          renderInput={(params) => (
            <TextField
              {...params}
              label="Huvudmeny"
              helperText="Visas överst på sidan, i den här ordningen. Övriga sidor visas på raderna under den."
            />
          )}
        />
        <Autocomplete
          multiple
          options={pages
            .filter(
              (page) =>
                page.slug !== values.home_page &&
                !page.slug.includes('/') &&
                !Menu.slugs(values.main_menu).includes(page.slug),
            )
            .map((page) => page.slug)}
          getOptionLabel={(slug) => pages.find((page) => page.slug === slug)?.title ?? slug}
          value={Menu.slugs(values.footer_menu)}
          onChange={(_event, slugs) => setValues({ ...values, footer_menu: slugs.join(',') })}
          renderInput={(params) => (
            <TextField
              {...params}
              label="Övriga sidor"
              helperText="Visas först på raderna under huvudmenyn, i den här ordningen. Övriga följer i bokstavsordning."
            />
          )}
        />
        <Autocomplete
          multiple
          options={pages
            .filter((page) => page.slug !== values.home_page && !page.slug.includes('/'))
            .map((page) => page.slug)}
          getOptionLabel={(slug) => pages.find((page) => page.slug === slug)?.title ?? slug}
          value={Menu.slugs(values.hidden_pages)}
          onChange={(_event, slugs) => setValues({ ...values, hidden_pages: slugs.join(',') })}
          renderInput={(params) => (
            <TextField
              {...params}
              label="Dolda i menyn"
              helperText="Visas inte i menyerna, men går att nå genom länkar på andra sidor."
            />
          )}
        />
        <FormControlLabel
          control={
            <Switch
              checked={values.signup_enabled === '1'}
              onChange={(event) =>
                setValues({ ...values, signup_enabled: event.target.checked ? '1' : '0' })
              }
            />
          }
          label="Ta emot ansökningar om medlemskap"
        />
        <FormControlLabel
          control={
            <Switch
              checked={values.snow_enabled === '1'}
              onChange={(event) =>
                setValues({ ...values, snow_enabled: event.target.checked ? '1' : '0' })
              }
            />
          }
          label="Visa snöfall"
        />
        {status && <Alert severity={status.ok ? 'success' : 'error'}>{status.text}</Alert>}
        <Box>
          <Button type="submit" variant="contained">
            Spara inställningar
          </Button>
        </Box>
      </Stack>
    </Paper>
  );
}

/** The tabs, each with its own address under /admin. */
const TABS = [
  { slug: 'anvandare', label: 'Användare' },
  { slug: 'ansokningar', label: 'Ansökningar' },
  { slug: 'turneringar', label: 'Turneringar' },
  { slug: 'spelare', label: 'Spelare' },
  { slug: 'diagram', label: 'Diagram' },
  { slug: 'bibliotek', label: 'Bibliotek' },
  { slug: 'installningar', label: 'Inställningar' },
] as const;

/**
 * The Admin page: users, applications for membership, tournaments, players, the
 * rating diagrams, the club's library and settings, each on a tab of its own. Below the tournaments tab is the editor
 * of one tournament, `/admin/turneringar/<id>`, or `ny` for a new one. `/admin` opens the applications when some are waiting, so
 * the count in the header leads straight to them, and the users otherwise.
 */
export function Admin() {
  const { applications } = useSession();
  const { '*': path = '' } = useParams();
  const [slug, item, ...rest] = path.split('/');
  const tab =
    rest.length === 0 && (item === undefined || slug === 'turneringar')
      ? TABS.find((entry) => entry.slug === slug)
      : undefined;
  if (!tab) {
    return <Navigate to={`/admin/${applications > 0 ? 'ansokningar' : 'anvandare'}`} replace />;
  }

  return (
    <Page wide>
      <Typography variant="h1" sx={{ mb: 2 }}>
        Administration
      </Typography>
      <ContentSyncAlert />
      <Tabs
        value={tab.slug}
        variant="scrollable"
        allowScrollButtonsMobile
        aria-label="Delar av administrationen"
        sx={{ mb: 3, borderBottom: 1, borderColor: 'divider' }}
      >
        {TABS.map((entry) => (
          <Tab
            key={entry.slug}
            value={entry.slug}
            component={Link}
            to={`/admin/${entry.slug}`}
            label={
              entry.slug === 'ansokningar' && applications > 0 ? (
                <Badge
                  badgeContent={applications}
                  color="error"
                  // Inline after the label: raised above it, the tab row would cut it off.
                  sx={{
                    alignItems: 'center',
                    '& .MuiBadge-badge': { position: 'static', transform: 'none', ml: 1 },
                  }}
                >
                  {entry.label}
                </Badge>
              ) : (
                entry.label
              )
            }
          />
        ))}
      </Tabs>
      {tab.slug === 'anvandare' && <Users />}
      {tab.slug === 'ansokningar' && <Applications />}
      {tab.slug === 'turneringar' &&
        (item ? <TournamentEditor id={item === 'ny' ? undefined : item} /> : <Tournaments />)}
      {tab.slug === 'spelare' && <Players />}
      {tab.slug === 'diagram' && <DiagramAdmin />}
      {tab.slug === 'bibliotek' && <LibraryAdmin />}
      {tab.slug === 'installningar' && (
        <Stack spacing={3}>
          <SettingsForm />
          <SeasonsPanel />
        </Stack>
      )}
    </Page>
  );
}
