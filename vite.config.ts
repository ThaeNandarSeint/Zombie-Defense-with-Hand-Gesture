import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // The API (npm run server:dev) runs separately; proxying keeps it same-origin so the session cookie just works.
    // ws: true forwards the online co-op WebSocket (/api/mp) too.
    proxy: { '/api': { target: `http://localhost:${process.env.API_PORT ?? 3001}`, changeOrigin: false, ws: true } },
  },
});
