import { createTheme } from '@mui/material/styles';
import { svSE } from '@mui/material/locale';

/**
 * Brand colours that are the same in light and dark mode: the night-blue band
 * used by the header, the menu drawer and the home page hero.
 */
export const brand = {
  night: '#0c2347',
  onNight: '#f4f6fb',
  nightMuted: '#aebbd4',
  nightBorder: 'rgb(244 246 251 / 0.18)',
  gold: '#f2b84b',
  goldDark: '#dfa32f',
};

/**
 * The MUI theme: Uppsala blue and gold. Colours follow the system setting
 * unless the visitor picks a mode with ThemeSwitch; MUI then stores the choice
 * and sets `data-theme` on <html>. The storage key and the attribute are also
 * used by the inline script in index.html: keep them in step.
 */
export const THEME_STORAGE_KEY = 'ubgf.theme';

export const theme = createTheme(
  {
    cssVariables: { colorSchemeSelector: 'data-theme' },
    colorSchemes: {
      light: {
        palette: {
          primary: { main: '#1a4fb5' },
          secondary: { main: '#b07a12' },
          background: { default: '#f6f7fb', paper: '#ffffff' },
          text: { primary: '#0f1b2d', secondary: '#5b6678' },
          divider: '#dfe4ee',
        },
      },
      dark: {
        palette: {
          primary: { main: brand.gold },
          secondary: { main: '#8fb4ff' },
          background: { default: '#0b1220', paper: '#131c2f' },
          text: { primary: '#e8edf6', secondary: '#97a3b8' },
          divider: '#26324b',
        },
      },
    },
    shape: { borderRadius: 10 },
    typography: {
      fontFamily: "Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
      h1: { fontSize: 'clamp(1.8rem, 1.3rem + 2vw, 2.5rem)', fontWeight: 800, letterSpacing: '-0.02em' },
      h2: { fontSize: 'clamp(1.3rem, 1.1rem + 0.8vw, 1.6rem)', fontWeight: 700, letterSpacing: '-0.02em' },
      button: { textTransform: 'none', fontWeight: 600 },
    },
    components: {
      MuiButton: { defaultProps: { disableElevation: true } },
      MuiPaper: { defaultProps: { elevation: 0 } },
      MuiTextField: { defaultProps: { fullWidth: true } },
    },
  },
  svSE,
);
