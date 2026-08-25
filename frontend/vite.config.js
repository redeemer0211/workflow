import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The dev server proxies /graphql to the backend so the browser only ever
// talks to one origin (localhost:5173) — same trick nginx does in production.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/graphql': 'http://localhost:4000',
    },
  },
});
