import ArrowBack from '@mui/icons-material/ArrowBack';
import EditOutlined from '@mui/icons-material/EditOutlined';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import MuiLink from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api/ApiClient';
import { ApiError } from '../api/ApiError';
import type { RenderedPage } from '../api/types';
import { Permissions } from '../auth/Permissions';
import { MarkdownLayout } from '../markdown/MarkdownLayout';
import { MonthSections } from '../markdown/MonthSections';
import { NewsSections } from '../markdown/NewsSections';
import { Menu } from '../menu/Menu';
import { VISIBILITY_NAMES } from '../text/labels';
import { ChoiceRow } from './ChoiceRow';
import { Loading } from './Loading';
import { Login } from './Login';
import { MarkdownContent } from './MarkdownContent';
import { Page } from './Page';
import { useSession } from './session';

type State =
  | { status: 'loading' }
  | { status: 'ready'; page: RenderedPage }
  | { status: 'error'; code: number; message: string };

export function PageView({ slug, home }: { slug: string; home?: boolean }) {
  const { user, pages, settings } = useSession();
  const [state, setState] = useState<State>({ status: 'loading' });
  const isAdmin = Permissions.isAdmin(user);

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

  // A page that redirects sends its visitors on, replacing this address in the
  // history so the back button does not return here. Administrators stay, to edit it.
  const redirect = state.status === 'ready' && !isAdmin ? state.page.redirect : undefined;
  useEffect(() => {
    if (redirect) window.location.replace(redirect);
  }, [redirect]);

  // A page with a news list in sections (such as Arkiv's years) shows one section at
  // a time, with a row of them at the top of the page to choose from.
  const sections = useMemo(
    () => (state.status === 'ready' ? NewsSections.names(state.page.html) : []),
    [state],
  );
  const [params] = useSearchParams();
  // Sections named after months (Ranking's Historik) are chosen by year and month.
  const months = useMemo(() => MonthSections.parse(sections), [sections]);
  const month = months
    ? MonthSections.choose(months, params.get(NewsSections.PARAM), params.get(MonthSections.PARAM))
    : undefined;
  // The section the address names (`?ar=2024`), or else the first.
  const named = params.get(NewsSections.PARAM);
  const section = month
    ? month.name
    : sections.length === 0
      ? undefined
      : named !== null && sections.includes(named)
        ? named
        : sections[0];

  // A main menu page's views (Ranking's Lista, Diagram and Historik) stand in a row at
  // the top of each of them, and of the pages that belong to one (the seasons Historik links to).
  const views = home ? undefined : new Menu(pages, settings).section(`/p/${slug}`);

  // Pages with wide tables get the wide column.
  const wide = useMemo(
    () => home || (state.status === 'ready' && MarkdownLayout.wantsWideColumn(state.page.html)),
    [state, home],
  );

  if (state.status === 'loading' || redirect) return <Loading fill />;

  if (state.status === 'error') {
    if (state.code === 401) return <Login message="Logga in för att läsa den här sidan." />;
    if (state.code === 404) {
      return (
        <Page>
          <Alert
            severity="info"
            action={
              isAdmin && (
                <Button
                  component={Link}
                  to={`/new?slug=${encodeURIComponent(slug)}`}
                  color="inherit"
                  size="small"
                >
                  Skapa den
                </Button>
              )
            }
          >
            Sidan finns inte.
          </Alert>
        </Page>
      );
    }
    return (
      <Page>
        <Alert severity="error">{state.message}</Alert>
      </Page>
    );
  }

  const { page } = state;
  // A page in a sub directory links back to the page the directory is named after, if there is one.
  // Not for a page under one in the main menu: the header lists it beside its parent then.
  const parentSlug = page.slug.includes('/') ? page.slug.split('/')[0] : undefined;
  const parent =
    parentSlug && !Menu.slugs(settings.main_menu).includes(parentSlug)
      ? pages.find((other) => other.slug === parentSlug)
      : undefined;
  return (
    <Page wide={wide}>
      <article>
        {isAdmin && (
          <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end', mb: 1 }}>
            <Chip label={VISIBILITY_NAMES[page.visibility]} size="small" variant="outlined" />
            <Button
              component={Link}
              // The home page only shows the latest news, which are written on Arkiv.
              to={home ? '/edit/arkiv' : `/edit/${page.slug}`}
              size="small"
              startIcon={<EditOutlined />}
            >
              {home ? 'Redigera nyheter' : 'Redigera'}
            </Button>
          </Stack>
        )}
        {page.redirect && (
          <Alert severity="info" sx={{ mb: 2 }}>
            Besökare skickas vidare till{' '}
            <MuiLink href={page.redirect} sx={{ overflowWrap: 'anywhere' }}>
              {page.redirect}
            </MuiLink>
            . Bara administratörer ser sidan.
          </Alert>
        )}
        {parent && (
          <Button component={Link} to={`/p/${parent.slug}`} size="small" startIcon={<ArrowBack />}>
            {parent.title}
          </Button>
        )}
        {views && (
          <ChoiceRow
            label="Vyer"
            choices={views.views.map((view) => ({
              key: view.to,
              label: view.label,
              to: view.to,
              active: view.to === views.current,
            }))}
            sx={{ pb: 1.5, mb: 3, borderBottom: 1, borderColor: 'divider' }}
          />
        )}
        {months && month ? (
          <>
            <ChoiceRow
              label="År"
              choices={[...new Set(months.map((entry) => entry.year))].map((year) => ({
                key: year,
                label: year,
                to: { search: `?${NewsSections.PARAM}=${year}` },
                active: year === month.year,
              }))}
              sx={{ pb: 1 }}
            />
            <ChoiceRow
              label="Månad"
              choices={MonthSections.SHORT.map((short, index) => ({
                key: short,
                label: short,
                to: {
                  search: `?${NewsSections.PARAM}=${month.year}&${MonthSections.PARAM}=${short}`,
                },
                active: index === month.month,
                // A month without matches cannot be chosen.
                disabled: !months.some(
                  (entry) => entry.year === month.year && entry.month === index,
                ),
              }))}
              sx={{ pb: 1.5, mb: 3, borderBottom: 1, borderColor: 'divider' }}
            />
          </>
        ) : (
          sections.length > 0 && (
            <ChoiceRow
              label="Delar av sidan"
              choices={sections.map((name) => ({
                key: name,
                label: name,
                to: { search: `?${NewsSections.PARAM}=${encodeURIComponent(name)}` },
                active: name === section,
                // A choice made further down the page starts the section from its beginning.
                onClick: () => window.scrollTo({ top: 0 }),
              }))}
              // Part of the page, but it stays under the header as the page scrolls (Arkiv's years).
              sx={{
                position: 'sticky',
                top: 'var(--header-height, 0px)',
                zIndex: 1,
                bgcolor: 'background.default',
                // Out to the edge of the page on the left, over the news' grey points as they
                // pass under it, the years staying where they are.
                ml: { xs: -2, sm: -3 },
                pl: { xs: 2, sm: 3 },
                // Under its line the text fades as it slides in under the row.
                '&::after': {
                  content: '""',
                  position: 'absolute',
                  top: '100%',
                  left: 0,
                  right: 0,
                  height: 22,
                  pointerEvents: 'none',
                  background: (theme) =>
                    `linear-gradient(${theme.palette.background.default}, transparent)`,
                },
                pt: 1,
                pb: 1.5,
                mb: 3,
                borderBottom: 1,
                borderColor: 'divider',
              }}
            />
          )
        )}
        <MarkdownContent html={page.html} home={home} text={!wide} section={section} />
      </article>
    </Page>
  );
}
