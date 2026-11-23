import DarkModeOutlined from '@mui/icons-material/DarkModeOutlined';
import LightModeOutlined from '@mui/icons-material/LightModeOutlined';
import SettingsBrightnessOutlined from '@mui/icons-material/SettingsBrightnessOutlined';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import { useColorScheme } from '@mui/material/styles';
import { brand } from './theme';

type Mode = 'system' | 'light' | 'dark';

const OPTIONS: { mode: Mode; label: string; icon: typeof DarkModeOutlined }[] = [
  { mode: 'system', label: 'Följ systemets tema', icon: SettingsBrightnessOutlined },
  { mode: 'light', label: 'Ljust tema', icon: LightModeOutlined },
  { mode: 'dark', label: 'Mörkt tema', icon: DarkModeOutlined },
];

/**
 * Lets the visitor choose between the system, light and dark colour theme.
 * Styled for the night-blue header and menu drawer, where it is used.
 */
export function ThemeSwitch() {
  const { mode, setMode } = useColorScheme();

  return (
    <ToggleButtonGroup
      exclusive
      size="small"
      value={mode ?? 'system'}
      onChange={(_event, next: Mode | null) => {
        if (next) setMode(next);
      }}
      aria-label="Färgtema"
      sx={{
        '& .MuiToggleButton-root': {
          px: 1,
          color: brand.onNight,
          borderColor: brand.nightBorder,
          '&.Mui-selected, &.Mui-selected:hover': { color: brand.night, bgcolor: brand.gold },
        },
      }}
    >
      {OPTIONS.map(({ mode: value, label, icon: Icon }) => (
        <ToggleButton key={value} value={value} aria-label={label} title={label}>
          <Icon fontSize="small" />
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
