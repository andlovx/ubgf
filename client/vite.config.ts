import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  // Read PORT from the repository root .env so the proxy follows the server.
  const env = loadEnv(mode, '..', '');
  const server = `http://localhost:${env.PORT || 3000}`;

  return {
    plugins: [react()],
    server: {
      port: 5173,
      // The browser only ever talks to this origin, so the session cookie and
      // the OAuth callbacks work the same in development as in production.
      // /media is where the server serves uploaded images.
      proxy: { '/api': server, '/auth': server, '/media': server },
    },
  };
});
