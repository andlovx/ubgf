import Box from '@mui/material/Box';
import Container from '@mui/material/Container';
import Link from '@mui/material/Link';
import { useMatch } from 'react-router-dom';
import { Menu } from '../menu/Menu';
import { menuLinkProps } from './menuLinkProps';
import { useSession } from './session';
import { brand } from './theme';

/**
 * The site footer: the pages that are not in the header's main menu, on a
 * darker band. On the home page the band is the ground under the town: the
 * silhouette of Uppsala stands on it, in the same colour. The links are for
 * wide screens only; on narrow screens the menu drawer lists every page.
 */
export function Footer() {
  const { pages, settings } = useSession();
  const { other } = new Menu(pages, settings);
  const isHome = useMatch('/') !== null;
  if (other.length === 0 && !isHome) return null;

  return (
    // Above the sky behind the snow (react/Snow.tsx), so comets pass behind it.
    <Box component="footer" sx={{ position: 'relative', zIndex: 1 }}>
      {isHome && (
        <Box
          component="img"
          src="/images/uppsala-silhouette.svg"
          // Every snowflake that reaches the silhouette lands on it (react/Snow.tsx).
          data-snow="sticky"
          alt="Uppsalas siluett med slottet och domkyrkan"
          sx={{
            display: 'block',
            width: '100%',
            // The artwork keeps its proportions, so its top (the spires of the cathedral)
            // is never cut off on wide screens. On narrow screens it keeps a least height
            // and is cropped at its sides instead, never squeezed.
            height: 'auto',
            minHeight: 140,
            mt: { xs: 2, md: 6 },
            objectFit: 'cover',
            objectPosition: 'center bottom',
          }}
        />
      )}
      <Box
        // The ground: snow does not fall through it (react/Snow.tsx).
        data-snow="ground"
        sx={{
          display: { xs: other.length > 0 && !isHome ? 'none' : 'block', md: 'block' },
          color: brand.soft,
          bgcolor: isHome ? brand.ground : brand.band,
          borderTop: isHome ? 'none' : `3px solid ${brand.line}`,
          // The silhouette's ground continues into the band without a seam.
          mt: isHome ? '-1px' : 0,
        }}
      >
        <Container maxWidth="lg" sx={{ py: { xs: 2, md: 5 } }}>
          <Box
            component="nav"
            aria-label="Fler sidor"
            sx={{
              display: { xs: 'none', md: 'grid' },
              gap: 1.5,
              gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
            }}
          >
            {other.map((link) => (
              <Link
                key={link.to}
                {...menuLinkProps(link)}
                underline="hover"
                sx={{ '&.active': { color: brand.ink, textDecoration: 'underline' } }}
              >
                {link.label}
              </Link>
            ))}
          </Box>
        </Container>
      </Box>
    </Box>
  );
}
