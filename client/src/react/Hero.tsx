import Box from '@mui/material/Box';
import Container from '@mui/material/Container';
import Typography from '@mui/material/Typography';
import { useSession } from './session';
import { brand } from './theme';

/** The banner across the top of the home page: the site's name over the Uppsala skyline. */
export function Hero() {
  const { settings } = useSession();
  const { site_title: title, site_tagline: tagline } = settings;

  return (
    <Box component="section" sx={{ overflow: 'hidden', color: brand.onNight, bgcolor: brand.night }}>
      <Container maxWidth="lg" sx={{ pt: { xs: 4, md: 8 } }}>
        {tagline && (
          <Typography
            sx={{
              mb: 1,
              color: brand.gold,
              fontSize: '0.85rem',
              fontWeight: 700,
              letterSpacing: '0.16em',
              textTransform: 'uppercase',
            }}
          >
            {title}
          </Typography>
        )}
        <Typography
          component="h1"
          sx={{
            maxWidth: '14em',
            fontSize: 'clamp(2.1rem, 1.2rem + 4.5vw, 4rem)',
            fontWeight: 800,
            lineHeight: 1.05,
            letterSpacing: '-0.035em',
          }}
        >
          {tagline || title}
        </Typography>
      </Container>
      {/*
        The artwork is far wider than this box on every screen, so `cover` only
        ever crops its sides: a narrow screen shows the castle and cathedral in
        the middle, a wide one shows more of the town, and the spires and the
        moon at the top are never cut off.
      */}
      <Box
        component="img"
        src="/images/uppsala-skyline.svg"
        alt="Uppsalas siluett med slottet och domkyrkan, speglad i ån som en rad backgammonspetsar"
        sx={{
          display: 'block',
          width: '100%',
          height: 'clamp(170px, 20vw, 320px)',
          mt: { xs: 1, md: 3 },
          objectFit: 'cover',
          objectPosition: 'center bottom',
        }}
      />
    </Box>
  );
}
