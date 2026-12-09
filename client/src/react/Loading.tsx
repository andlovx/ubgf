import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';

/**
 * A spinner while something loads. With `fill` it takes the height of the screen,
 * so that the footer (the town's silhouette) stays below it while a page loads
 * instead of rising into view for a moment.
 */
export function Loading({ fill }: { fill?: boolean }) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', py: 6, minHeight: fill ? '100vh' : 0 }}>
      <CircularProgress aria-label="Läser in…" />
    </Box>
  );
}
