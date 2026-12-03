import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  // Ports come from the repo-root .env shared with the server, so two checkouts can run side by side.
  const env = loadEnv(mode, '../..', '');
  return {
    // The router plugin must run before React so it can split route files first.
    plugins: [tanstackRouter({ target: 'react', autoCodeSplitting: true }), react(), tailwindcss()],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    // VITE_* variables come from the same .env.
    envDir: '../..',
    server: {
      port: Number(env.WEB_PORT || 5173),
      strictPort: true,
      // Reached through a cloudflared tunnel and Discord's proxy during development.
      allowedHosts: true,
      // tRPC HTTP batches and WebSocket subscriptions both live under /api/trpc.
      proxy: { '/api': { target: `http://127.0.0.1:${env.PORT || 3001}`, ws: true } },
    },
    build: { target: 'es2022' },
  };
});
