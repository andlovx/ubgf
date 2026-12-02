import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FormControlLabel from '@mui/material/FormControlLabel';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useState, type FormEvent } from 'react';
import { api } from '../api/ApiClient';
import type { Settings } from '../api/types';
import { Menu } from '../menu/Menu';
import { Applications } from './Applications';
import { Page } from './Page';
import { useSession } from './session';
import { Users } from './Users';

function SettingsForm() {
  const { settings, pages, refresh } = useSession();
  const [values, setValues] = useState<Settings>(settings);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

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
    <Paper variant="outlined" sx={{ p: 3 }}>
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
        <Autocomplete
          multiple
          options={pages
            .filter((page) => page.slug !== values.home_page && !page.slug.includes('/'))
            .map((page) => page.slug)}
          getOptionLabel={(slug) => pages.find((page) => page.slug === slug)?.title ?? slug}
          value={Menu.slugs(values.main_menu)}
          onChange={(_event, slugs) => setValues({ ...values, main_menu: slugs.join(',') })}
          renderInput={(params) => (
            <TextField
              {...params}
              label="Huvudmeny"
              helperText="Visas överst på sidan, i den här ordningen. Övriga sidor visas i sidfoten."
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

export function Admin() {
  // Changed after an application is approved, so the member list loads again.
  const [usersVersion, setUsersVersion] = useState(0);
  return (
    <Page wide>
      <Typography variant="h1" sx={{ mb: 3 }}>
        Administration
      </Typography>
      <Box
        sx={{
          display: 'grid',
          gap: 3,
          alignItems: 'start',
          gridTemplateColumns: { lg: 'minmax(0, 1fr) minmax(0, 1.8fr)' },
        }}
      >
        <Applications onDecided={() => setUsersVersion((version) => version + 1)} />
        <SettingsForm />
        <Users key={usersVersion} />
      </Box>
    </Page>
  );
}
