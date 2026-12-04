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
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { api } from '../api/ApiClient';
import { Permissions } from '../auth/Permissions';
import { Menu } from '../menu/Menu';
import { AccountMenu } from './AccountMenu';
import { menuLinkProps } from './menuLinkProps';
import { useSession } from './session';
import { brand } from './theme';

const BAND = { color: brand.ink, bgcolor: brand.band, backgroundImage: 'none' };
/** NavLink marks the current page with the `active` class. */
const LINK = {
  color: brand.soft,
  fontWeight: 400,
  fontSize: '1rem',
  '&.active': { color: brand.ink, textDecoration: 'underline', textUnderlineOffset: '6px' },
};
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
 * The site header. Wide screens show the main menu inline (the other pages are
 * in the footer); narrow screens show every page in a drawer.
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

  async function logout() {
    closeMenu();
    await api.logout();
    await refresh();
    navigate('/');
  }

  return (
    // Positioned and given the app bar's z-index, so that it lies above the falling
    // snow (react/Snow.tsx) and no snow falls over the header.
    <AppBar
      position="relative"
      elevation={0}
      sx={{
        ...BAND,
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
          <Box sx={{ display: { xs: 'none', md: 'flex' }, flex: 1, alignItems: 'center', gap: 1 }}>
            {/* Centred in the space left over, so that half of it is between the name and the
                menu and half between the menu and the account. */}
            <Box
              component="nav"
              aria-label="Sidor"
              sx={{ display: 'flex', flex: 1, flexWrap: 'wrap', justifyContent: 'center' }}
            >
              {menu.main.map((link) => (
                <Button key={link.to} {...menuLinkProps(link)} sx={LINK}>
                  {link.label}
                </Button>
              ))}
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
          <Box sx={{ display: { md: 'none' }, flex: 1 }} />
          <IconButton
            color="inherit"
            edge="end"
            aria-label="Öppna menyn"
            onClick={() => setMenuOpen(true)}
            sx={{ display: { md: 'none' } }}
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
          {menu.main.map((link) => (
            <ListItemButton key={link.to} {...menuLinkProps(link)} sx={LINK}>
              <ListItemText primary={link.label} />
            </ListItemButton>
          ))}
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
