import { fileURLToPath } from 'node:url';
import { lingui } from '@lingui/vite-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Web modules with translated text use Lingui macros and import .po catalogs, like in apps/web/vite.config.ts.
  plugins: [lingui({ macroTransform: true })],
  // The web app imports its own modules as `@/…` (see apps/web/vite.config.ts); tests need the same alias.
  resolve: { alias: { '@': fileURLToPath(new URL('./apps/web/src', import.meta.url)) } },
});
