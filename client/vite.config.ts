import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  // Read PORT from the repository root .env so the proxy follows the server.
  const env = loadEnv(mode, '..', '');
  const server = `http://localhost:${env.PORT || 3000}`;

  return {
    plugins: [react()],
    // The charts and the formatted editor are loaded lazily, so the dev server
    // would only find them when a page first needs them and then re-bundle its
    // dependencies while running. A page could then mix modules from both
    // bundles, with two copies of MUI's theme context: the charts lost the
    // site theme (dark text in dark mode). Bundling them from the start avoids that.
    optimizeDeps: {
      include: ['@mui/x-charts/LineChart', '@mui/x-charts/BarChart', '@mdxeditor/editor'],
    },
    server: {
      port: 5173,
      // The browser only ever talks to this origin, so the session cookie and
      // the OAuth callbacks work the same in development as in production.
      // /media is where the server serves uploaded images.
      proxy: { '/api': server, '/auth': server, '/media': server },
    },
  };
});
