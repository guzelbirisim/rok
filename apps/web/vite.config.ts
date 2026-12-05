import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lingui } from '@lingui/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

/**
 * The app version (telemetry, Settings > About, and the reload when the server runs another build): `ROK_VERSION`
 * when the build sets it (images are built without .git), else the checkout's short git sha.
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

const DND_CONTEXT = 'jsx(DndContext, { autoScroll';

/**
 * react-chessboard bundles dnd-kit and doesn't pass its `accessibility` prop, so screen readers would hear
 * dnd-kit's English drag instructions. This hands its DndContext the translated texts from `lib/i18n/dnd.ts`,
 * and fails the build if a react-chessboard update moves the code it patches.
 */
function chessboardDndA11y(): Plugin {
  return {
    name: 'rok:chessboard-dnd-a11y',
    transform(code, id) {
      if (!/[\\/]react-chessboard[\\/]dist[\\/]index\.esm\.js(\?|$)/.test(id)) return;
      if (!code.includes(DND_CONTEXT)) this.error('react-chessboard changed: update chessboardDndA11y in vite.config.ts');
      return `import { dndAccessibility as __rokDndA11y } from '@/lib/i18n/dnd';\n${code.replace(
        DND_CONTEXT,
        'jsx(DndContext, { accessibility: __rokDndA11y(), autoScroll',
      )}`;
    },
  };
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
      chessboardDndA11y(),
    ],
    define: { __APP_VERSION__: JSON.stringify(appVersion()), __BUILD_DATE__: JSON.stringify(new Date().toISOString()) },
    resolve: {
      alias: [
        { find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
        // React 19 has the hook the shim polyfills (about 0.7 kB of first-load JS saved).
        {
          find: /^use-sync-external-store\/shim(\/index\.js)?$/,
          replacement: fileURLToPath(new URL('./src/lib/useSyncExternalStoreShim.ts', import.meta.url)),
        },
      ],
    },
    // Served as source in development too, so chessboardDndA11y can patch it (pre-bundled deps skip plugins).
    optimizeDeps: { exclude: ['react-chessboard'] },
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
