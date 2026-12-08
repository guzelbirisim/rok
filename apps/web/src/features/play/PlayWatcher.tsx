import { Trans, useLingui } from '@lingui/react/macro';
import type { ChallengeView, LobbySection } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { useRouterState } from '@tanstack/react-router';
import { CheckIcon, SwordsIcon, XIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { playSound } from '@/lib/sound';
import { track } from '@/lib/telemetry';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { Illustration } from '@/ui/kit/Illustration';
import { tintStyle } from '@/ui/kit/tints';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { describeSetup, modeInfo } from '../modes/registry';
import { useRoom } from '../room/RoomProvider';
import { useAutoOpenSession, useOpenSession } from '../session/openSession';
import { gameToOpen } from './autoOpen';
import { ExpiryRing } from './ExpiryRing';

type Go = (sessionId: string) => void;

/**
 * Mounted once in the root layout. Pops a toast for challenges aimed at you (open ones too, when
 * you're not in the lobby) and takes you to a game the moment one you're in starts.
 */
export function PlayWatcher() {
  const { snapshot } = useRoom();
  const me = useSession((s) => s.user);
  const openSession = useOpenSession();
  const autoOpen = useAutoOpenSession();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const seen = useRef<{ roomId: string; challenges: Set<string>; live: Set<string> } | null>(null);
  const where = useRef(pathname);
  where.current = pathname;

  useEffect(() => {
    const lobby = snapshot?.sections.lobby;
    if (!snapshot || !lobby || !me) return;
    const go: Go = openSession;
    const first = seen.current?.roomId !== snapshot.roomId;
    const before = first ? null : seen.current;

    // Nobody gets pulled out of a game: while you play, challenges for you stay in the lobby.
    const playing = lobby.live.some((g) => g.seats.some((s) => s.user?.id === me.id));
    for (const c of incomingFor(lobby, me.id)) {
      if (before?.challenges.has(c.id) || first || playing) continue;
      if (c.to === null && where.current === '/play') continue;
      const left = c.expiresAt - Date.now();
      if (left <= 0) continue;
      playSound('notify');
      // The server drops it when it expires and the dismissal below closes the toast; the duration is a fallback.
      // pointer-events-auto: an open dialog or sheet (a first-time help sheet) turns pointer events off on <body>,
      // which would leave the pop-up visible but dead. Tapping it counts as outside the dialog, so the dialog closes
      // as the tap goes through; keyboard focus stays trapped in the dialog as before.
      toast.custom((t) => <ChallengeToast challenge={c} go={go} close={() => toast.dismiss(t)} />, {
        id: c.id,
        duration: left,
        className: 'pointer-events-auto',
      });
    }
    const open = new Set(lobby.challenges.map((c) => c.id));
    for (const id of before?.challenges ?? []) if (!open.has(id)) toast.dismiss(id);

    const target = gameToOpen(lobby.live, me.id, before?.live ?? null, where.current);
    if (target) {
      void autoOpen(target).then((opened) => {
        if (opened) playSound('gameStart');
      });
    }

    seen.current = { roomId: snapshot.roomId, challenges: open, live: new Set(lobby.live.map((g) => g.id)) };
  }, [snapshot, me, openSession, autoOpen]);

  return null;
}

function incomingFor(lobby: LobbySection, userId: string): ChallengeView[] {
  return lobby.challenges.filter((c) => c.from.id !== userId && (c.to === null || c.to.id === userId));
}

/** Rich toast: avatar, mode, settings, Accept/Decline. Rendered by the Toaster, outside the router, so it gets `go`. */
function ChallengeToast({ challenge, go, close }: { challenge: ChallengeView; go: Go; close: () => void }) {
  const trpc = useTRPC();
  const { t } = useLingui();
  const ui = modeInfo(challenge.setup.mode);
  const game = `${t(ui.label)} ${t(describeSetup(challenge.setup))}`;
  const onError = (err: unknown) => toast.error(errorMessage(err));
  const accept = useMutation(
    trpc.lobby.accept.mutationOptions({
      onSuccess: ({ sessionId }) => {
        close();
        track('challenge', { action: 'accepted', mode: challenge.setup.mode });
        go(sessionId);
      },
      onError,
    }),
  );
  const decline = useMutation(
    trpc.lobby.decline.mutationOptions({
      onSuccess: () => {
        track('challenge', { action: 'declined', mode: challenge.setup.mode });
        close();
      },
      onError,
    }),
  );

  return (
    <div
      style={tintStyle(ui.tint)}
      className="flex w-[min(92vw,360px)] items-center gap-3 rounded-3xl border bg-[linear-gradient(120deg,color-mix(in_oklab,var(--tint)_35%,var(--popover))_0%,var(--popover)_70%)] p-3 shadow-pop"
    >
      <span className="relative">
        <UserAvatar user={challenge.from} size="lg" />
        <Illustration name={ui.illustration} className="absolute -right-2 -bottom-2 size-7" />
      </span>
      {/* The answers sit under the text: beside it, a 360px pop-up left the game itself cut off. */}
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-display text-lg leading-tight font-semibold">{challenge.from.name}</span>
        <span className="line-clamp-2 text-sm leading-tight font-semibold text-muted-foreground">
          {challenge.to ? t`challenges you · ${game}` : t`wants a game · ${game}`}
        </span>
        <div className="mt-2 flex items-center justify-end gap-1.5">
          <ExpiryRing challenge={challenge} />
          <Button
            size="icon-sm"
            variant="secondary"
            aria-label={challenge.to ? t`Decline` : t`Dismiss`}
            disabled={decline.isPending}
            onClick={() => (challenge.to ? decline.mutate({ id: challenge.id }) : close())}
          >
            <XIcon />
          </Button>
          <Button size="sm" disabled={accept.isPending} onClick={() => accept.mutate({ id: challenge.id })}>
            {challenge.to ? <CheckIcon /> : <SwordsIcon />} <Trans>Play</Trans>
          </Button>
        </div>
      </div>
    </div>
  );
}
