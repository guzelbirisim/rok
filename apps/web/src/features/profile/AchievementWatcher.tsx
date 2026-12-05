import { Trans, useLingui } from '@lingui/react/macro';
import type { AchievementId } from '@rok/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useSubscription } from '@trpc/tanstack-react-query';
import { lazy, Suspense, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { syncedLook } from '@/features/settings/cosmetics';
import { playSound } from '@/lib/sound';
import { track } from '@/lib/telemetry';
import { useTRPC } from '@/lib/trpc';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { useSession } from '@/stores/session';
import { useSettings } from '@/stores/settings';
import { Button } from '@/ui/button';
import { Illustration } from '@/ui/kit/Illustration';
import { Toaster } from '@/ui/sonner';
import { ACHIEVEMENTS } from './achievementCatalog';

// Its own chunk: the celebration pulls in motion and confetti, needed only once someone taps a toast.
const UnlockCelebration = lazy(() => import('./UnlockCelebration'));

/** Unlock toasts get their own toaster: the app's toasts sit top center, over the menu. */
const TOASTER = 'achievements';
/** How long an unlock toast stays. */
const TOAST_MS = 5000;

/**
 * Mounted once in the root layout (a lazy chunk). Keeps this device's board and pieces in line with the
 * account's pick (only free ones when signed out), and pops a toast when an achievement unlocks; tapping
 * it shows the celebration with the reward. A toast never covers a game, the celebration only opens on a tap.
 */
export default function AchievementWatcher() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const status = useSession((s) => s.status);
  const signedIn = status === 'signedIn';
  const mine = useQuery({ ...trpc.cosmetics.mine.queryOptions(), enabled: signedIn });
  // The last one tapped stays set while the overlay fades out.
  const [shown, setShown] = useState<{ id: AchievementId; open: boolean } | null>(null);

  useEffect(() => {
    if (status === 'loading' || status === 'error' || (signedIn && !mine.data)) return;
    const { pieceSet, boardTheme, set } = useSettings.getState();
    const look = syncedLook({ pieces: pieceSet, board: boardTheme }, signedIn ? (mine.data ?? null) : null);
    if (look.pieces !== pieceSet || look.board !== boardTheme) set({ pieceSet: look.pieces, boardTheme: look.board });
  }, [status, signedIn, mine.data]);

  useSubscription(
    trpc.achievements.unlocks.subscriptionOptions(undefined, {
      enabled: signedIn,
      onData: (ids) => {
        for (const achievement of ids) track('achievement_unlock', { achievement });
        void queryClient.invalidateQueries({ queryKey: trpc.achievements.list.queryKey() });
        void queryClient.invalidateQueries({ queryKey: trpc.cosmetics.mine.queryKey() });
        playSound('star');
        const first = ids[0];
        if (!first) return;
        const open = ids.length === 1 ? () => setShown({ id: first, open: true }) : () => void navigate({ to: '/profile' });
        toast.custom(
          (id) => (
            <UnlockToast
              ids={ids}
              open={() => {
                toast.dismiss(id);
                open();
              }}
            />
          ),
          { duration: TOAST_MS, toasterId: TOASTER },
        );
      },
    }),
  );

  return (
    <>
      <UnlockToaster />
      {shown && (
        <Suspense fallback={null}>
          <UnlockCelebration id={shown.id} open={shown.open} onClose={() => setShown({ ...shown, open: false })} />
        </Suspense>
      )}
    </>
  );
}

/**
 * Where unlock toasts show, clear of the navigation: top right under the top bar on wide screens, bottom center
 * above the tab bar on phones (the shell's --shell-top and --shell-bottom, read from the root).
 */
function UnlockToaster() {
  const wide = useMediaQuery('(min-width: 48rem)');
  return wide ? (
    <Toaster id={TOASTER} position="top-right" offset={{ top: 'calc(var(--shell-top) + 8px)', right: 16 }} />
  ) : (
    <Toaster
      id={TOASTER}
      position="bottom-center"
      offset={{ bottom: 'calc(var(--shell-bottom) + 8px)' }}
      mobileOffset={{ bottom: 'calc(var(--shell-bottom) + 8px)', left: 16, right: 16 }}
    />
  );
}

function UnlockToast({ ids, open }: { ids: AchievementId[]; open: () => void }) {
  const { t } = useLingui();
  const first = ids[0]!;
  const info = ACHIEVEMENTS[first];
  const count = ids.length;
  return (
    <div className="flex w-[min(22rem,calc(100vw-2rem))] items-center gap-3 arcade-panel bg-popover p-3">
      <Illustration name={count === 1 ? info.illustration : 'trophy'} className="size-10 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="arcade-label text-xs text-star">
          <Trans>Achievement unlocked!</Trans>
        </span>
        <span className="truncate font-extrabold">{count === 1 ? t(info.title) : t`${count} new achievements`}</span>
      </div>
      <Button size="sm" variant="accent" onClick={open}>
        <Trans>See</Trans>
      </Button>
    </div>
  );
}
