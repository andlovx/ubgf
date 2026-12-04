import { createTheme } from '@mui/material/styles';
import { svSE } from '@mui/material/locale';

/**
 * The site's own colours, for what the MUI palette has no name for: the darker
 * band of the header and footer, the ground under the town on the home page,
 * and the red of the logo.
 */
export const brand = {
  /** The header, the footer and panels. */
  band: '#222224',
  /** The lines that close the header band above and below. */
  line: '#161616',
  /** The town's silhouette on the home page, and the footer below it. */
  ground: '#151516',
  ink: '#f6f4ef',
  soft: '#dcd9d2',
  /** The dark red of the avatar. */
  deepRed: '#7d1a1e',
  red: '#e0343c',
};

const SERIF = "'Source Serif 4', Georgia, 'Times New Roman', serif";
const SANS = "'Source Sans 3', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

/**
 * The MUI theme: one look, dark grey with light text, and red only as an
 * accent. Headings are set in a serif, everything else in a sans. The CSS
 * variables it defines (`--mui-palette-*`) are what styles.css takes its
 * colours from. The page background is also set in index.html, for the moment
 * before the app has loaded: keep the two the same.
 */
export const theme = createTheme(
  {
    cssVariables: true,
    palette: {
      mode: 'dark',
      // Light on dark: a contained button is a light button with dark text.
      primary: { main: brand.ink, contrastText: '#2c2c2f' },
      secondary: { main: brand.soft, contrastText: '#2c2c2f' },
      error: { main: brand.red },
      // A light yellow: what needs looking at, such as a book that should be back.
      warning: { main: '#f4f4a1', contrastText: '#1f1f1f' },
      // A book that can be borrowed: a filled green label with white text.
      success: { main: '#2e7d4f', contrastText: '#ffffff' },
      background: { default: '#2c2c2f', paper: brand.band },
      text: { primary: brand.ink, secondary: '#aeaba4' },
      divider: 'rgba(255, 255, 255, 0.14)',
    },
    shape: { borderRadius: 8 },
    typography: {
      fontFamily: SANS,
      fontSize: 15,
      h1: {
        fontFamily: SERIF,
        fontSize: 'clamp(2rem, 1.5rem + 2vw, 2.75rem)',
        fontWeight: 400,
        letterSpacing: '-0.015em',
      },
      h2: {
        fontFamily: SERIF,
        fontSize: 'clamp(1.4rem, 1.2rem + 0.8vw, 1.75rem)',
        fontWeight: 400,
        letterSpacing: '-0.01em',
      },
      h3: { fontFamily: SERIF, fontSize: '1.3rem', fontWeight: 400 },
      button: { textTransform: 'none', fontWeight: 600 },
    },
    components: {
      MuiButton: { defaultProps: { disableElevation: true } },
      MuiPaper: {
        defaultProps: { elevation: 0 },
        styleOverrides: {
          // No lighter overlay on raised surfaces: a panel is one flat, darker grey.
          root: { backgroundImage: 'none' },
          outlined: { border: 'none', borderRadius: 12 },
        },
      },
      MuiTextField: { defaultProps: { fullWidth: true } },
      MuiLink: { defaultProps: { underline: 'always', color: 'inherit' } },
      MuiTab: { styleOverrides: { root: { textTransform: 'none', fontSize: '1.05rem' } } },
      MuiTableCell: {
        styleOverrides: {
          // Column headings as small grey capitals.
          head: ({ theme: current }) => ({
            color: current.palette.text.secondary,
            fontSize: '0.78rem',
            fontWeight: 600,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
          }),
        },
      },
      MuiTableSortLabel: {
        styleOverrides: { root: { '&.Mui-active': { color: 'inherit' } } },
      },
    },
  },
  svSE,
);
