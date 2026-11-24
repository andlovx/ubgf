import Box from '@mui/material/Box';
import Container from '@mui/material/Container';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import { NavLink } from 'react-router-dom';
import { Menu } from '../menu/Menu';
import { useSession } from './session';
import { brand } from './theme';

/**
 * The site footer: the pages that are not in the header's main menu. Wide
 * screens only; on narrow screens the menu drawer lists every page instead.
 */
export function Footer() {
  const { pages, settings } = useSession();
  const { other } = new Menu(pages, settings);
  if (other.length === 0) return null;

  return (
    <Box
      component="footer"
      sx={{ display: { xs: 'none', md: 'block' }, color: brand.onNight, bgcolor: brand.night }}
    >
      <Container maxWidth="lg" sx={{ py: 4 }}>
        <Typography
          component="h2"
          sx={{
            mb: 1.5,
            color: brand.gold,
            fontSize: '0.8rem',
            fontWeight: 700,
            letterSpacing: '0.16em',
            textTransform: 'uppercase',
          }}
        >
          Fler sidor
        </Typography>
        <Box
          component="nav"
          aria-label="Fler sidor"
          sx={{
            display: 'grid',
            gap: 1,
            gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
          }}
        >
          {other.map((link) => (
            <Link
              key={link.to}
              component={NavLink}
              to={link.to}
              underline="hover"
              sx={{ color: 'inherit', '&.active': { color: brand.gold } }}
            >
              {link.label}
            </Link>
          ))}
        </Box>
      </Container>
    </Box>
  );
}
