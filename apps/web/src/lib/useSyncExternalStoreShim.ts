// `use-sync-external-store/shim` polyfills a hook React 18+ already has; vite.config.ts points the
// package's imports (from @lingui/react and the selector helper) here, so its fallback code stays out of the bundle.
export { useSyncExternalStore } from 'react';
