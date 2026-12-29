import Box from '@mui/material/Box';
import { SnowSurface } from '../snow/SnowSurface';
import { useTown } from './useTown';

/**
 * The silhouette of Uppsala at the bottom of the pages where the town stands
 * (useTown): the home page and the pages the header links to.
 * The page ends with the artwork's own ground below the hill. Other pages end
 * without it. The links to the pages are all in the header.
 */
export function Footer() {
  const town = useTown();
  if (!town) return null;

  return (
    // Above the sky and the falling snow (react/Snow.tsx), so both pass behind the town,
    // also while the page bounces at its end; below the header.
    <Box
      component="footer"
      sx={{
        position: 'relative',
        zIndex: (theme) => theme.zIndex.appBar - 1,
        mt: { xs: 2, md: 6 },
      }}
    >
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
      {/* The snow lying on the silhouette. It is here and not in the window's layer of
          falling snow so that it moves with the silhouette when the page bounces. */}
      <canvas
        data-snow="layer"
        aria-hidden
        style={{
          position: 'absolute',
          left: 0,
          top: -SnowSurface.LAYER_MARGIN,
          width: '100%',
          height: `calc(100% + ${SnowSurface.LAYER_MARGIN}px)`,
          pointerEvents: 'none',
        }}
      />
    </Box>
  );
}
