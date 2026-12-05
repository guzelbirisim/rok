/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_DISCORD_CLIENT_ID: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Git sha (or `ROK_VERSION`) baked in by vite.config.ts; undefined under Vitest. */
declare const __APP_VERSION__: string;
