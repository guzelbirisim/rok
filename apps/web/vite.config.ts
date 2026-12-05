import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lingui } from '@lingui/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

/**
 * The app version telemetry reports: `ROK_VERSION` when the build sets it (images are built without
 * .git), else the checkout's short git sha.
 */
function appVersion(): string {
  if (process.env.ROK_VERSION) return process.env.ROK_VERSION;
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'dev';
  }
}

export default defineConfig(({ mode }) => {
  // Ports come from the repo-root .env shared with the server, so two checkouts can run side by side.
  const env = loadEnv(mode, '../..', '');
  return {
    // The router plugin must run before React so it can split route files first.
    plugins: [
      tanstackRouter({ target: 'react', autoCodeSplitting: true }),
      // Translations: transforms the macros and compiles imported .po catalogs. Builds keep each message's
      // English text beside its id (the default keeps only ids), so English renders without a catalog.
      lingui({ macroTransform: { macro: { descriptorFields: 'message' } } }),
      react(),
      tailwindcss(),
    ],
    define: { __APP_VERSION__: JSON.stringify(appVersion()) },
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
