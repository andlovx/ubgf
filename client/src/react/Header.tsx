import AddIcon from '@mui/icons-material/Add';
import MenuIcon from '@mui/icons-material/Menu';
import AppBar from '@mui/material/AppBar';
import Badge from '@mui/material/Badge';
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
import { useSession } from './session';
import { brand } from './theme';
import { ThemeSwitch } from './ThemeSwitch';

const NIGHT = { color: brand.onNight, bgcolor: brand.night, backgroundImage: 'none' };
/** NavLink marks the current page with the `active` class. */
const LINK = { color: 'inherit', '&.active': { color: brand.gold } };
const LOGIN = { color: brand.night, bgcolor: brand.gold, '&:hover': { bgcolor: brand.goldDark } };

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
  const menu = new Menu(pages, settings);

  async function logout() {
    closeMenu();
    await api.logout();
    await refresh();
    navigate('/');
  }

  return (
    <AppBar
      position="sticky"
      elevation={0}
      sx={{ ...NIGHT, borderBottom: `1px solid ${brand.nightBorder}` }}
    >
      <Container maxWidth="lg">
        <Toolbar disableGutters sx={{ gap: 2 }}>
          <Box
            component={Link}
            to="/"
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.25,
              color: 'inherit',
              textDecoration: 'none',
              fontWeight: 800,
              fontSize: '1.2rem',
              letterSpacing: '0.04em',
            }}
          >
            <Box
              component="img"
              src="/favicon.svg"
              alt=""
              sx={{ width: 28, height: 28, borderRadius: '7px' }}
            />
            {settings.site_title}
          </Box>

          {/* Wide screens: everything inline. */}
          <Box sx={{ display: { xs: 'none', md: 'flex' }, flex: 1, alignItems: 'center', gap: 1 }}>
            <Box
              component="nav"
              aria-label="Sidor"
              sx={{ display: 'flex', flex: 1, flexWrap: 'wrap' }}
            >
              {menu.main.map((link) => (
                <Button key={link.to} component={NavLink} to={link.to} sx={LINK}>
                  {link.label}
                </Button>
              ))}
            </Box>
            <ThemeSwitch />
            {isAdmin && (
              <>
                <Button component={NavLink} to="/new" startIcon={<AddIcon />} sx={LINK}>
                  Ny sida
                </Button>
                <Button
                  component={NavLink}
                  to="/admin"
                  sx={LINK}
                  title={applications > 0 ? `${applications} ansökningar väntar` : undefined}
                >
                  <Badge
                    badgeContent={applications}
                    color="error"
                    sx={{ '& .MuiBadge-badge': { right: -10 } }}
                  >
                    Admin
                  </Badge>
                </Button>
              </>
            )}
            {user ? (
              <>
                <Button
                  component={NavLink}
                  to="/konto"
                  title="Mitt konto"
                  sx={{ ...LINK, color: brand.nightMuted, fontWeight: 400 }}
                >
                  {user.name}
                </Button>
                <Button variant="outlined" color="inherit" onClick={() => void logout()}>
                  Logga ut
                </Button>
              </>
            ) : (
              <Button component={NavLink} to="/login" variant="contained" sx={LOGIN}>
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
        slotProps={{ paper: { sx: { ...NIGHT, width: 'min(20rem, 85vw)' } } }}
      >
        <List component="nav" aria-label="Sidor" onClick={closeMenu}>
          {menu.main.map((link) => (
            <ListItemButton key={link.to} component={NavLink} to={link.to} sx={LINK}>
              <ListItemText primary={link.label} />
            </ListItemButton>
          ))}
          {/* The drawer lists every page: the main ones first, then the rest. */}
          {menu.main.length > 0 && menu.other.length > 0 && (
            <Divider sx={{ my: 1, borderColor: brand.nightBorder }} />
          )}
          {menu.other.map((link) => (
            <ListItemButton key={link.to} component={NavLink} to={link.to} dense sx={LINK}>
              <ListItemText primary={link.label} />
            </ListItemButton>
          ))}
          {isAdmin && (
            <>
              <Divider sx={{ my: 1, borderColor: brand.nightBorder }} />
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
          <ThemeSwitch />
          {user ? (
            <>
              <Button
                component={NavLink}
                to="/konto"
                onClick={closeMenu}
                sx={{ ...LINK, color: brand.nightMuted, justifyContent: 'flex-start', px: 0 }}
              >
                {user.name} – Mitt konto
              </Button>
              <Button variant="outlined" color="inherit" onClick={() => void logout()}>
                Logga ut
              </Button>
            </>
          ) : (
            <Button
              component={NavLink}
              to="/login"
              variant="contained"
              sx={LOGIN}
              onClick={closeMenu}
            >
              Logga in
            </Button>
          )}
        </Box>
      </Drawer>
    </AppBar>
  );
}
