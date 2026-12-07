import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api/ApiClient';
import type { RenderedPage } from '../api/types';
import type { SeasonYear } from '../results/SeasonTable';
import { MarkdownContent } from './MarkdownContent';

type Term = 'varen' | 'hosten';
type View = 'slutstallning' | 'turneringar';
const TERMS: { term: Term; label: string }[] = [
  { term: 'varen', label: 'Våren' },
  { term: 'hosten', label: 'Hösten' },
];
const VIEWS: { view: View; label: string }[] = [
  { view: 'slutstallning', label: 'Slutställning' },
  { view: 'turneringar', label: 'Turneringar' },
];

/** A choice in the rows: grey, and the one chosen bold on a lighter background. */
const CHOICE = {
  color: 'text.secondary',
  minWidth: 0,
  px: 1.25,
  py: '3px',
  lineHeight: 1.5,
  borderRadius: '6px',
  fontWeight: 400,
  flexShrink: 0,
  '&.active': { color: 'text.primary', fontWeight: 600, bgcolor: 'rgba(255, 255, 255, 0.08)' },
};

const slug = (href: string) => href.replace(/^\/p\//, '');

/**
 * Poängjakten's Historik as a choice: the years in a row, then Våren and Hösten,
 * then Slutställning (the standings) and Turneringar (the Thursday tournaments), and under them the season chosen, read from its
 * own page: its standings, or the results of its Thursday tournaments. The
 * choice is in the address (`?ar=2025&termin=hosten&visa=turneringar`), so it can
 * be linked to. A term a year lacks cannot be chosen; going to such a year
 * chooses the other term. On a narrow screen the years are one row to swipe.
 */
export function SeasonBrowser({ years }: { years: SeasonYear[] }) {
  const [params] = useSearchParams();
  const year = years.find((entry) => entry.year === params.get('ar')) ?? years[0];
  const links = (term: Term) => (term === 'varen' ? year?.var : year?.host);
  const askedTerm = params.get('termin') as Term | null;
  const term: Term =
    askedTerm && links(askedTerm) ? askedTerm : links('varen') ? 'varen' : 'hosten';
  const season = links(term);
  const view: View =
    params.get('visa') === 'turneringar' && season?.results ? 'turneringar' : 'slutstallning';

  const href = view === 'turneringar' ? season?.results : season?.standings;
  const slugs = href ? [slug(href)] : [];
  const key = slugs.join(' ');

  const [pages, setPages] = useState<{ key: string; pages: RenderedPage[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    setError(null);
    Promise.all(slugs.map((s) => api.page(s))).then(
      (loaded) => !cancelled && setPages({ key, pages: loaded }),
      (err: unknown) => !cancelled && setError((err as Error).message),
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for `slugs`.
  }, [key]);

  if (!year) return null;
  // The latest term of the latest year is the season under way: its standings are not final.
  const latest = years[0];
  const current = year === latest && term === (latest?.host ? 'hosten' : 'varen');
  const link = (y: string, t: Term, v: View) => ({ search: `?ar=${y}&termin=${t}&visa=${v}` });
  const row = { display: 'flex', gap: 0.5, pb: 1 };

  return (
    <Box sx={{ my: 2 }}>
      <Box
        component="nav"
        aria-label="År"
        sx={{
          ...row,
          flexWrap: { xs: 'nowrap', md: 'wrap' },
          overflowX: { xs: 'auto', md: 'visible' },
        }}
      >
        {years.map((entry) => (
          <Button
            key={entry.year}
            component={Link}
            to={link(entry.year, term, view)}
            className={entry.year === year.year ? 'active' : undefined}
            sx={CHOICE}
          >
            {entry.year}
          </Button>
        ))}
      </Box>
      <Box component="nav" aria-label="Termin" sx={row}>
        {TERMS.map(({ term: t, label }) => (
          <Button
            key={t}
            component={Link}
            to={link(year.year, t, view)}
            disabled={!links(t)}
            className={t === term ? 'active' : undefined}
            sx={CHOICE}
          >
            {label}
          </Button>
        ))}
      </Box>
      <Box
        component="nav"
        aria-label="Visa"
        sx={{ ...row, pb: 1.5, mb: 2, borderBottom: 1, borderColor: 'divider' }}
      >
        {VIEWS.map(({ view: v, label }) => (
          <Button
            key={v}
            component={Link}
            to={link(year.year, term, v)}
            disabled={v === 'turneringar' && !season?.results}
            className={v === view ? 'active' : undefined}
            sx={CHOICE}
          >
            {v === 'slutstallning' && current ? 'Ställning' : label}
          </Button>
        ))}
      </Box>
      {error ? (
        <Alert severity="error">{error}</Alert>
      ) : pages?.key !== key ? (
        <Typography color="text.secondary">Hämtar …</Typography>
      ) : (
        pages.pages.map((page) => <MarkdownContent key={page.slug} html={page.html} />)
      )}
    </Box>
  );
}
