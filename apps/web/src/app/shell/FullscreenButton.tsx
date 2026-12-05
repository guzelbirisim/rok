import { useLingui } from '@lingui/react/macro';
import { Maximize2, Minimize2 } from 'lucide-react';
import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void): () => void {
  document.addEventListener('fullscreenchange', onChange);
  return () => document.removeEventListener('fullscreenchange', onChange);
}

const isFullscreen = () => document.fullscreenElement !== null;

/**
 * Fills the whole screen with the app. Discord decides whether its Activity frame may go full screen
 * (the iframe's `allow` list), so the button only shows where the browser reports it can work.
 */
export function FullscreenButton() {
  const active = useSyncExternalStore(subscribe, isFullscreen);
  const { t } = useLingui();
  if (!document.fullscreenEnabled) return null;

  const label = active ? t`Leave full screen` : t`Full screen`;
  const toggle = () => {
    if (active) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => {});
  };
  return (
    <button
      type="button"
      onClick={toggle}
      title={label}
      aria-label={label}
      className="grid size-9 place-items-center rounded-full bg-surface-2 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-4 focus-visible:ring-ring/60"
    >
      {active ? <Minimize2 className="size-4.5" /> : <Maximize2 className="size-4.5" />}
    </button>
  );
}
