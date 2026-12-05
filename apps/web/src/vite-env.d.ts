/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_DISCORD_CLIENT_ID: string;
  /** Invite to Rok's community Discord server; Settings > About shows the link only when it's set. */
  readonly VITE_COMMUNITY_INVITE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Git sha (or `ROK_VERSION`) baked in by vite.config.ts; undefined under Vitest. */
declare const __APP_VERSION__: string;
/** When this bundle was built (ISO), baked in by vite.config.ts; undefined under Vitest. */
declare const __BUILD_DATE__: string;
