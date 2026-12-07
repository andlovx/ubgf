import AddIcon from '@mui/icons-material/Add';
import AdminPanelSettingsOutlined from '@mui/icons-material/AdminPanelSettingsOutlined';
import ExpandMore from '@mui/icons-material/ExpandMore';
import Logout from '@mui/icons-material/Logout';
import PersonOutline from '@mui/icons-material/PersonOutlined';
import Avatar from '@mui/material/Avatar';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Typography from '@mui/material/Typography';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Permissions } from '../auth/Permissions';
import { ROLE_NAMES } from '../text/labels';
import { useSession } from './session';
import { brand } from './theme';

/** Up to two initials, for a user without a picture from Google or Facebook. */
function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('');
}

/**
 * The logged-in user's menu in the header on wide screens: one button with
 * their picture and name, holding the account page, the tools for
 * administrators, the colour theme and logging out. A red count on the
 * button tells administrators that applications for membership are waiting.
 */
export function AccountMenu({ onLogout }: { onLogout: () => void }) {
  const { user, applications } = useSession();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  if (!user) return null;

  const isAdmin = Permissions.isAdmin(user);
  const waiting = isAdmin ? applications : 0;
  const close = () => setAnchor(null);

  return (
    <>
      <Button
        color="inherit"
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        aria-label={`Meny för ${user.name}${waiting > 0 ? `, ${waiting} ansökningar väntar` : ''}`}
        onClick={(event) => setAnchor(event.currentTarget)}
        endIcon={<ExpandMore />}
        sx={{ textTransform: 'none', fontWeight: 500, pl: 0.5, borderRadius: 999 }}
      >
        <Badge
          badgeContent={waiting}
          color="error"
          overlap="circular"
          sx={{ mr: { xs: 0, xl: 1.25 } }}
        >
          <Avatar
            src={user.avatarUrl ?? undefined}
            alt=""
            // Pictures from Google are refused when the request names the site.
            slotProps={{ img: { referrerPolicy: 'no-referrer' } }}
            sx={{
              width: 40,
              height: 40,
              fontSize: 15,
              fontWeight: 600,
              color: brand.ink,
              bgcolor: brand.deepRed,
            }}
          >
            {initials(user.name)}
          </Avatar>
        </Badge>
        <Box
          component="span"
          // The name only where there is room for it beside the main menu; the menu that
          // opens shows it too.
          sx={{
            display: { xs: 'none', xl: 'inline' },
            maxWidth: 180,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {user.name}
        </Box>
      </Button>

      <Menu
        variant="menu"
        anchorEl={anchor}
        open={anchor !== null}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { minWidth: 260, mt: 0.5 } } }}
      >
        <Box key="who" sx={{ px: 2, pt: 1, pb: 1.5 }}>
          <Typography sx={{ fontWeight: 600 }}>{user.name}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
            {user.email}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {ROLE_NAMES[user.role]}
          </Typography>
        </Box>
        <Divider key="divider-account" />
        <MenuItem key="account" component={Link} to="/konto" onClick={close}>
          <ListItemIcon>
            <PersonOutline fontSize="small" />
          </ListItemIcon>
          <ListItemText>Mitt konto</ListItemText>
        </MenuItem>
        {isAdmin && [
          <MenuItem key="new" component={Link} to="/new" onClick={close}>
            <ListItemIcon>
              <AddIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText>Ny sida</ListItemText>
          </MenuItem>,
          <MenuItem key="admin" component={Link} to="/admin" onClick={close}>
            <ListItemIcon>
              <AdminPanelSettingsOutlined fontSize="small" />
            </ListItemIcon>
            <ListItemText>Administration</ListItemText>
            {waiting > 0 && (
              <Chip
                label={`${waiting} ${waiting === 1 ? 'ansökan' : 'ansökningar'}`}
                color="error"
                size="small"
                sx={{ ml: 2 }}
              />
            )}
          </MenuItem>,
        ]}
        <Divider key="divider-logout" />
        <MenuItem
          key="logout"
          onClick={() => {
            close();
            onLogout();
          }}
        >
          <ListItemIcon>
            <Logout fontSize="small" />
          </ListItemIcon>
          <ListItemText>Logga ut</ListItemText>
        </MenuItem>
      </Menu>
    </>
  );
}
