import Box from '@mui/material/Box';
import Container from '@mui/material/Container';
import Link from '@mui/material/Link';
import { Menu } from '../menu/Menu';
import { menuLinkProps } from './menuLinkProps';
import { useSession } from './session';
import { useTown } from './useTown';
import { brand } from './theme';

/**
 * The site footer: the pages that are not in the header's main menu, on a
 * darker band. Where the town stands (useTown) the band is the ground under it: the
 * silhouette of Uppsala stands on it, in the same colour. The links are for
 * wide screens only; on narrow screens the menu drawer lists every page.
 */
export function Footer() {
  const { pages, settings } = useSession();
  const { other } = new Menu(pages, settings);
  // The home page and the footer's own pages stand in the town (useTown).
  const town = useTown();
  if (other.length === 0 && !town) return null;

  const links = other.map((link) => (
    <Link
      key={link.to}
      {...menuLinkProps(link)}
      underline="hover"
      sx={{ '&.active': { color: brand.ink, textDecoration: 'underline' } }}
    >
      {link.label}
    </Link>
  ));

  return (
    // Above the sky behind the snow (react/Snow.tsx), so comets pass behind it.
    <Box component="footer" sx={{ position: 'relative', zIndex: 1 }}>
      {town && (
        <Box
          sx={{
            position: 'relative',
            mt: { xs: 2, md: 6 },
            // The links in the castle are placed in the artwork's own measure: a share of its width.
            containerType: 'inline-size',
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
          <Box
            component="nav"
            aria-label="Fler sidor"
            sx={{
              // Only where the castle is wide enough for its columns; elsewhere the links
              // stand in the ground below.
              display: { xs: 'none', lg: 'grid' },
              position: 'absolute',
              // The artwork is 1440 units wide and as wide as the window. The links begin in
              // the castle, 268 units from the left and 217 from the top, in columns 125
              // units apart (the fourth, short in the only row that goes past it, 95) and
              // rows 27 apart, and run on down into the ground.
              left: unit(268),
              top: unit(217),
              gridTemplateColumns: `repeat(3, ${unit(125)}) ${unit(95)}`,
              gridAutoColumns: unit(125),
              gridAutoRows: unit(27),
              alignItems: 'center',
              fontSize: 'clamp(14px, 1.05cqw, 17px)',
              whiteSpace: 'nowrap',
              color: brand.soft,
            }}
          >
            {links.map((link, index) => {
              const [row, column] = Footer.castleCell(index);
              return (
                <Box key={link.key} sx={{ gridRow: row, gridColumn: column }}>
                  {link}
                </Box>
              );
            })}
          </Box>
        </Box>
      )}
      <Box
        // The ground: snow does not fall through it (react/Snow.tsx).
        data-snow="ground"
        sx={{
          display: { xs: other.length > 0 && !town ? 'none' : 'block', md: 'block' },
          color: brand.soft,
          bgcolor: town ? brand.ground : brand.band,
          borderTop: town ? 'none' : `3px solid ${brand.line}`,
          // The silhouette's ground continues into the band without a seam. On the home page,
          // where the links stand in the ground, the band is drawn up over half of the ground
          // below the lowest point of the hill, so they stand nearer the town. That ground is
          // 54 of the artwork's 300 units, and the artwork is as wide as the window: 3.75 %
          // of its width. Where they stand in the castle, the band is a strip of ground.
          mt: town ? { xs: 'calc(-1px - 1.875vw)', lg: '-1px' } : 0,
          height: town ? { lg: 48 } : undefined,
        }}
      >
        <Container
          maxWidth="lg"
          // Under the town the links start near the ground and have more of it below them.
          sx={{
            display: town ? { lg: 'none' } : undefined,
            pt: { xs: 2, md: town ? 2.5 : 5 },
            pb: { xs: 2, md: town ? 8 : 5 },
          }}
        >
          <Box
            component="nav"
            aria-label="Fler sidor"
            sx={{
              display: { xs: 'none', md: 'grid' },
              gap: 1.5,
              gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
            }}
          >
            {links}
          </Box>
        </Container>
      </Box>
    </Box>
  );
}

/** A length in the silhouette's units, 1440 to its width, as a share of the footer's width. */
const unit = (units: number): string => `${(units / 1440) * 100}cqw`;

/**
 * Where the link at `index` stands in the castle, as [row, column]: three in the
 * first row, inside the castle, four in the second, where it meets the hill,
 * and the rest in the third, in the ground, running to the right.
 */
Footer.castleCell = (index: number): [number, number] =>
  index < 3 ? [1, index + 1] : index < 7 ? [2, index - 2] : [3, index - 6];
