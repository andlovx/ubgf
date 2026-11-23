import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const server = 'http://localhost:3000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // The browser only ever talks to this origin, so the session cookie and
    // the OAuth callbacks work the same in development as in production.
    proxy: { '/api': server, '/auth': server },
  },
});
