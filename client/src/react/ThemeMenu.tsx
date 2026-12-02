import Check from '@mui/icons-material/Check';
import DarkModeOutlined from '@mui/icons-material/DarkModeOutlined';
import LightModeOutlined from '@mui/icons-material/LightModeOutlined';
import SettingsBrightnessOutlined from '@mui/icons-material/SettingsBrightnessOutlined';
import IconButton from '@mui/material/IconButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import ListSubheader from '@mui/material/ListSubheader';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import { useColorScheme } from '@mui/material/styles';
import { useState, type ReactNode } from 'react';

type Mode = 'system' | 'light' | 'dark';

const OPTIONS: { mode: Mode; label: string; icon: ReactNode }[] = [
  { mode: 'system', label: 'Följ systemet', icon: <SettingsBrightnessOutlined fontSize="small" /> },
  { mode: 'light', label: 'Ljust', icon: <LightModeOutlined fontSize="small" /> },
  { mode: 'dark', label: 'Mörkt', icon: <DarkModeOutlined fontSize="small" /> },
];

/**
 * The colour theme choices as menu items, for any menu. A list rather than a
 * fragment, because MUI's menus need their items as direct children.
 */
export function themeMenuItems(current: Mode, choose: (mode: Mode) => void): ReactNode[] {
  return [
    <ListSubheader key="heading" sx={{ lineHeight: '36px', bgcolor: 'transparent' }}>
      Färgtema
    </ListSubheader>,
    ...OPTIONS.map((option) => (
      <MenuItem
        key={option.mode}
        selected={current === option.mode}
        onClick={() => choose(option.mode)}
        role="menuitemradio"
        aria-checked={current === option.mode}
      >
        <ListItemIcon>{option.icon}</ListItemIcon>
        <ListItemText>{option.label}</ListItemText>
        {current === option.mode && <Check fontSize="small" sx={{ ml: 2 }} />}
      </MenuItem>
    )),
  ];
}

/** The current colour theme and a way to change it, as MUI keeps them. */
export function useThemeMode(): [Mode, (mode: Mode) => void] {
  const { mode, setMode } = useColorScheme();
  return [mode ?? 'system', setMode];
}

/** A single button for the colour theme, for visitors who are not logged in. */
export function ThemeButton() {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [mode, setMode] = useThemeMode();
  const icon = OPTIONS.find((option) => option.mode === mode)?.icon;

  return (
    <>
      <IconButton
        color="inherit"
        aria-label="Färgtema"
        title="Färgtema"
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        onClick={(event) => setAnchor(event.currentTarget)}
      >
        {icon}
      </IconButton>
      <Menu
        anchorEl={anchor}
        open={anchor !== null}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        {themeMenuItems(mode, (next) => {
          setMode(next);
          setAnchor(null);
        })}
      </Menu>
    </>
  );
}
