import MenuIcon from '@mui/icons-material/Menu';
import AppBar from '@mui/material/AppBar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Container from '@mui/material/Container';
import Divider from '@mui/material/Divider';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Toolbar from '@mui/material/Toolbar';
import { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api/ApiClient';
import { Permissions } from '../auth/Permissions';
import { Menu, type MenuLink } from '../menu/Menu';
import { AccountMenu } from './AccountMenu';
import { menuLinkProps } from './menuLinkProps';
import { SECTION_PARAM, useSections } from './sections';
import { useSession } from './session';
import { brand } from './theme';

const BAND = { color: brand.ink, bgcolor: brand.band, backgroundImage: 'none' };
/**
 * NavLink marks the current page with the `active` class: a slightly lighter
 * background and bold text, in the main menu and in the rows under it.
 */
const ACTIVE = {
  color: brand.ink,
  fontWeight: 600,
  bgcolor: 'rgba(255, 255, 255, 0.08)',
  '&:hover': { bgcolor: 'rgba(255, 255, 255, 0.12)' },
};
const LINK = {
  color: brand.soft,
  fontWeight: 400,
  fontSize: '1rem',
  // Low, so the background of the current page is a band close around its name.
  py: '3px',
  px: 1.25,
  minWidth: 0,
  lineHeight: 1.5,
  borderRadius: '6px',
  '&.active': ACTIVE,
};
/** The other pages, under the main menu: smaller, greyer and closer together. */
const SECONDARY = {
  ...LINK,
  color: 'text.secondary',
  fontSize: '0.875rem',
  minWidth: 0,
  py: 0,
  lineHeight: 1.75,
};
/** The height of a row of other pages under the main menu, in rem: its line height times its size. */
const SECONDARY_LINE = 1.75 * 0.875;
/** A view or section in the drawer, indented under its main page. */
const DRAWER_SUB = { ...LINK, pl: 4, color: 'text.secondary', fontSize: '0.95rem' };
/** How many of the other pages stand in each row under the main menu. */
const SECONDARY_ROW = 7;
/** "Logga in" is a plain underlined link, like the other links of the site. */
const LOGIN = {
  color: brand.ink,
  fontSize: '1rem',
  textDecoration: 'underline',
  textUnderlineOffset: '6px',
  '&:hover': { textDecoration: 'underline' },
};

/** The club's name on two lines: its first word, then the rest. */
function nameLines(name: string): [string, string] {
  const space = name.indexOf(' ');
  return space < 0 ? [name, ''] : [name.slice(0, space), name.slice(space + 1)];
}

/**
 * The site header, which stays at the top as the page scrolls. Wide screens show
 * the main menu inline, with the other pages in rows under it, or, on a page
 * with sub pages such as Rankinglista or in sections such as Arkiv, those; narrow screens show every page in a drawer.
 */
export function Header() {
  const { user, settings, pages, applications, refresh } = useSession();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);

  const isAdmin = Permissions.isAdmin(user);
  const name = settings.site_tagline || settings.site_title;
  const [first, rest] = nameLines(name);
  const menu = new Menu(pages, settings);
  // A main menu page with sub pages (such as Rankinglista) puts them under the main menu
  // while it or one of them is shown, as a page in sections (Arkiv's years) puts those.
  const { pathname } = useLocation();
  const section = menu.section(decodeURI(pathname));
  const subpages = section?.views ?? [];
  // On a page of a main menu page's views, that page is marked, even when its address
  // lies elsewhere (a season Historik links to); otherwise NavLink marks the current page.
  const mainLink = (link: MenuLink) =>
    section && !link.external
      ? {
          component: Link,
          to: link.to,
          className: link.to === section.owner.to ? 'active' : undefined,
        }
      : menuLinkProps(link);
  // A page in sections (such as Arkiv's years) puts them under the main menu instead.
  const { sections, selected } = useSections();
  const sectionLink = (section: string) => ({
    component: Link,
    to: { search: `?${SECTION_PARAM}=${encodeURIComponent(section)}` },
    className: section === selected ? 'active' : undefined,
  });

  async function logout() {
    closeMenu();
    await api.logout();
    await refresh();
    navigate('/');
  }

  // The other pages, in rows under the main menu. Not the home page: the logo leads there.
  const secondary = menu.other.filter((link) => link.to !== '/');
  const rows = Array.from({ length: Math.ceil(secondary.length / SECONDARY_ROW) }, (_, row) =>
    secondary.slice(row * SECONDARY_ROW, (row + 1) * SECONDARY_ROW),
  );

  return (
    // Stays at the top while the page scrolls. Positioned and given the app bar's z-index,
    // so that it lies above the falling snow (react/Snow.tsx) and no snow falls over it.
    <AppBar
      position="sticky"
      elevation={0}
      sx={{
        ...BAND,
        top: 0,
        zIndex: 'appBar',
        borderTop: `2px solid ${brand.line}`,
        borderBottom: `3px solid ${brand.line}`,
      }}
    >
      <Container maxWidth="lg">
        <Toolbar disableGutters sx={{ gap: 2, minHeight: { xs: 72, md: 120 } }}>
          <Box
            component={Link}
            to="/"
            aria-label={`${name} – startsidan`}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: { xs: 1.25, md: 2 },
              color: 'inherit',
              textDecoration: 'none',
            }}
          >
            <Box
              component="img"
              src="/images/ubgf-logo.png"
              alt=""
              sx={{ width: { xs: 52, md: 80 }, height: { xs: 52, md: 80 } }}
            />
            <Box
              sx={{
                fontFamily: (theme) => theme.typography.h1.fontFamily,
                fontWeight: 600,
                fontSize: { xs: '1.05rem', md: '1.3rem' },
                lineHeight: 1.15,
                letterSpacing: '-0.005em',
              }}
            >
              {first}
              <br />
              {rest}
            </Box>
          </Box>

          {/* Wide screens: everything inline. */}
          <Box sx={{ display: { xs: 'none', lg: 'flex' }, flex: 1, alignItems: 'center', gap: 1 }}>
            {/* Centred in the space left over, so that half of it is between the name and the
                menus and half between the menus and the account. The other pages stand in
                rows under the main menu, beginning under its first link. */}
            <Box sx={{ display: 'flex', flex: 1, justifyContent: 'center' }}>
              <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
                <Box
                  component="nav"
                  aria-label="Sidor"
                  // On one line: the main menu does not break.
                  sx={{ display: 'flex', whiteSpace: 'nowrap' }}
                >
                  {menu.main.map((link) => (
                    <Button key={link.to} {...mainLink(link)} sx={LINK}>
                      {link.label}
                    </Button>
                  ))}
                </Box>
                {subpages.length > 0 ? (
                  <Box
                    component="nav"
                    aria-label="Undersidor"
                    // As tall as the rows of other pages it stands in place of.
                    sx={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      minHeight: `${rows.length * SECONDARY_LINE}rem`,
                    }}
                  >
                    {subpages.map((link) => (
                      <Button
                        key={link.to}
                        component={Link}
                        to={link.to}
                        // Marked only on itself: the page owning the others is not marked on them.
                        className={section?.current === link.to ? 'active' : undefined}
                        sx={SECONDARY}
                      >
                        {link.label}
                      </Button>
                    ))}
                  </Box>
                ) : sections.length > 0 ? (
                  <Box
                    component="nav"
                    aria-label="Delar av sidan"
                    // As tall as the rows of other pages it stands in place of, so the main
                    // menu above keeps its place when the page is chosen.
                    sx={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      minHeight: `${rows.length * SECONDARY_LINE}rem`,
                    }}
                  >
                    {sections.map((section) => (
                      <Button key={section} {...sectionLink(section)} sx={SECONDARY}>
                        {section}
                      </Button>
                    ))}
                  </Box>
                ) : (
                  rows.length > 0 && (
                    <Box component="nav" aria-label="Fler sidor">
                      {rows.map((row, index) => (
                        <Box key={index} sx={{ display: 'flex' }}>
                          {row.map((link) => (
                            <Button key={link.to} {...menuLinkProps(link)} sx={SECONDARY}>
                              {link.label}
                            </Button>
                          ))}
                        </Box>
                      ))}
                    </Box>
                  )
                )}
              </Box>
            </Box>
            {/* Everything about the visitor in one place: a menu when logged in. */}
            {user ? (
              <AccountMenu onLogout={() => void logout()} />
            ) : (
              <Button component={NavLink} to="/login" sx={LOGIN}>
                Logga in
              </Button>
            )}
          </Box>

          {/* Narrow screens: a button that opens the drawer below. */}
          <Box sx={{ display: { lg: 'none' }, flex: 1 }} />
          <IconButton
            color="inherit"
            edge="end"
            aria-label="Öppna menyn"
            onClick={() => setMenuOpen(true)}
            sx={{ display: { lg: 'none' } }}
          >
            <MenuIcon />
          </IconButton>
        </Toolbar>
      </Container>

      <Drawer
        anchor="right"
        open={menuOpen}
        onClose={closeMenu}
        slotProps={{ paper: { sx: { ...BAND, width: 'min(20rem, 85vw)' } } }}
      >
        <List component="nav" aria-label="Sidor" onClick={closeMenu}>
          {/* Each main page with its views (Poängjakten's Ställning and Historik) under it,
              indented, and the page shown with its sections (Arkiv's years). */}
          {menu.main.map((link) => [
            <ListItemButton key={link.to} {...mainLink(link)} sx={LINK}>
              <ListItemText primary={link.label} />
            </ListItemButton>,
            ...menu.views(link).map((view) => (
              <ListItemButton
                key={`${view.to} view`}
                component={Link}
                to={view.to}
                className={
                  section?.owner.to === link.to && section.current === view.to
                    ? 'active'
                    : undefined
                }
                dense
                sx={DRAWER_SUB}
              >
                <ListItemText primary={view.label} />
              </ListItemButton>
            )),
            ...(link.to === decodeURI(pathname) ? sections : []).map((name) => (
              <ListItemButton
                key={`${link.to} ${name}`}
                {...sectionLink(name)}
                dense
                sx={DRAWER_SUB}
              >
                <ListItemText primary={name} />
              </ListItemButton>
            )),
          ])}
          {/* The drawer lists every page: the main ones first, then the rest. */}
          {menu.main.length > 0 && menu.other.length > 0 && (
            <Divider sx={{ my: 1, borderColor: 'divider' }} />
          )}
          {menu.other.map((link) => (
            <ListItemButton key={link.to} {...menuLinkProps(link)} dense sx={LINK}>
              <ListItemText primary={link.label} />
            </ListItemButton>
          ))}
          {isAdmin && (
            <>
              <Divider sx={{ my: 1, borderColor: 'divider' }} />
              <ListItemButton component={NavLink} to="/new" sx={LINK}>
                <ListItemText primary="Ny sida" />
              </ListItemButton>
              <ListItemButton component={NavLink} to="/admin" sx={LINK}>
                <ListItemText
                  primary={applications > 0 ? `Admin (${applications} ansökningar)` : 'Admin'}
                />
              </ListItemButton>
            </>
          )}
        </List>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 'auto', p: 2 }}>
          {user ? (
            <>
              <Button
                component={NavLink}
                to="/konto"
                onClick={closeMenu}
                sx={{ ...LINK, justifyContent: 'flex-start', px: 0 }}
              >
                {user.name} – Mitt konto
              </Button>
              <Button variant="outlined" color="inherit" onClick={() => void logout()}>
                Logga ut
              </Button>
            </>
          ) : (
            <Button component={NavLink} to="/login" variant="contained" onClick={closeMenu}>
              Logga in
            </Button>
          )}
        </Box>
      </Drawer>
    </AppBar>
  );
}
