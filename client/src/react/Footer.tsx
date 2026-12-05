import Box from '@mui/material/Box';
import { useTown } from './useTown';
import { brand } from './theme';

/**
 * The silhouette of Uppsala at the bottom of the pages where the town stands
 * (useTown): the home page and the pages linked under the header's main menu.
 * The town stands on a strip of ground in the same colour. Other pages end
 * without it. The links to the pages are all in the header.
 */
export function Footer() {
  const town = useTown();
  if (!town) return null;

  return (
    // Above the sky behind the snow (react/Snow.tsx), so comets pass behind it.
    <Box component="footer" sx={{ position: 'relative', zIndex: 1, mt: { xs: 2, md: 6 } }}>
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
          objectFit: 'cover',
          objectPosition: 'center bottom',
        }}
      />
      <Box
        // The ground: snow does not fall through it (react/Snow.tsx). It continues the
        // silhouette's ground without a seam.
        data-snow="ground"
        sx={{ bgcolor: brand.ground, mt: '-1px', height: 48 }}
      />
    </Box>
  );
}
