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

    for (const c of incomingFor(lobby, me.id)) {
      if (before?.challenges.has(c.id) || first) continue;
      if (c.to === null && where.current === '/play') continue;
      playSound('notify');
      toast.custom((t) => <ChallengeToast challenge={c} go={go} close={() => toast.dismiss(t)} />, { id: c.id, duration: 20_000 });
    }
    const open = new Set(lobby.challenges.map((c) => c.id));
    for (const id of before?.challenges ?? []) if (!open.has(id)) toast.dismiss(id);

    const target = gameToOpen(lobby.live, me.id, before?.live ?? null, where.current);
    if (target) {
      void autoOpen(target).then((opened) => {
        if (opened) playSound('notify');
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
  const ui = modeInfo(challenge.setup.mode);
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
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-display text-lg leading-tight font-semibold">{challenge.from.name}</span>
        <span className="truncate text-sm font-semibold text-muted-foreground">
          {challenge.to ? 'challenges you' : 'wants a game'} · {ui.label} {describeSetup(challenge.setup)}
        </span>
      </div>
      <div className="flex gap-1.5">
        <Button
          size="icon-sm"
          variant="secondary"
          aria-label={challenge.to ? 'Decline' : 'Dismiss'}
          disabled={decline.isPending}
          onClick={() => (challenge.to ? decline.mutate({ id: challenge.id }) : close())}
        >
          <XIcon />
        </Button>
        <Button size="sm" disabled={accept.isPending} onClick={() => accept.mutate({ id: challenge.id })}>
          {challenge.to ? <CheckIcon /> : <SwordsIcon />} Play
        </Button>
      </div>
    </div>
  );
}
