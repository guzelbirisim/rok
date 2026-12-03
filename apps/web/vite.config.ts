import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // The router plugin must run before React so it can split route files first.
  plugins: [tanstackRouter({ target: 'react', autoCodeSplitting: true }), react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // VITE_* variables come from the repo-root .env shared with the server.
  envDir: '../..',
  server: {
    port: 5174,
    strictPort: true,
    // Reached through a cloudflared tunnel and Discord's proxy during development.
    allowedHosts: true,
    // tRPC HTTP batches and WebSocket subscriptions both live under /api/trpc.
    proxy: { '/api': { target: 'http://127.0.0.1:3002', ws: true } },
  },
  build: { target: 'es2022' },
});
