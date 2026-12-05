import { Trans, useLingui } from '@lingui/react/macro';
import { type ErrorComponentProps, useRouter, useRouterState } from '@tanstack/react-router';
import { RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { openExternal } from '@/lib/external';
import { isStaleChunkError, reloadForStaleChunk } from '@/lib/staleChunks';
import { reportError } from '@/lib/telemetry';
import { Button } from '@/ui/button';
import { errorCode, reportUrl } from './errorReport';
import { Splash } from './Splash';

/** "Something broke": friendly screen for errors thrown while loading or rendering a route. */
export function RouteError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  const page = useRouterState({ select: (s) => s.location.pathname });
  // Code of an older build that a deploy removed isn't a crash: load the new build once the server answers.
  const [updating] = useState(() => isStaleChunkError(error) && reloadForStaleChunk());
  const code = errorCode(error);
  useEffect(() => {
    if (!updating) reportError(error, 'boundary');
  }, [error, updating]);
  if (updating) return <Splash />;
  return (
    <div role="alert" className="flex min-h-[70dvh] flex-col items-center justify-center gap-4 px-4 py-8 text-center">
      <BrokenBot />
      <h1 className="arcade-title text-3xl sm:text-4xl">
        <Trans>Something broke</Trans>
      </h1>
      <p className="max-w-md font-bold text-muted-foreground">
        <Trans>That one's on us. Your streak and games are safe. Try again, and if it keeps happening, tell us what you were doing.</Trans>
      </p>
      <div className="flex flex-wrap justify-center gap-x-3 gap-y-4">
        <Button
          size="lg"
          onClick={() => {
            reset();
            void router.invalidate();
          }}
        >
          <RotateCcw /> <Trans>Try again</Trans>
        </Button>
        <Button size="lg" variant="secondary" onClick={() => openExternal(reportUrl(code, page))}>
          <Trans>Report it</Trans>
        </Button>
      </div>
      <span className="text-xs font-bold text-muted-foreground">
        <Trans>Error code: {code}</Trans>
      </span>
    </div>
  );
}

/** The Arcade bot, knocked a bit sideways with crossed-out eyes. */
function BrokenBot() {
  const { t } = useLingui();
  return (
    <svg viewBox="0 0 64 64" role="img" aria-label={t`A confused robot`} className="size-28 sm:size-32">
      <rect x="10" y="16" width="44" height="36" rx="10" fill="#ff7a1a" stroke="#0b0520" strokeWidth="4" transform="rotate(-6 32 34)" />
      <rect x="18" y="26" width="28" height="14" rx="6" fill="#0b0520" transform="rotate(-6 32 34)" />
      <path d="M23 30 l6 6 M29 30 l-6 6 M35 29 l6 6 M41 29 l-6 6" stroke="#ff3b6b" strokeWidth="3" strokeLinecap="round" />
      <path d="M30 16 V8" stroke="#0b0520" strokeWidth="4" strokeLinecap="round" />
      <circle cx="30" cy="7" r="4" fill="#ff4fd8" stroke="#0b0520" strokeWidth="3" />
    </svg>
  );
}
