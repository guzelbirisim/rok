import type { ChallengeView, LobbySection } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { useRouterState } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { playSound } from '@/lib/sound';
import { track } from '@/lib/telemetry';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useSession } from '@/stores/session';
import { useRoom } from '../room/RoomProvider';
import { useAutoOpenSession, useOpenSession } from '../session/openSession';
import { gameToOpen } from './autoOpen';
import { ChallengeToast } from './ChallengeToast';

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
      toast.custom((t) => <RoomChallengeToast challenge={c} go={go} close={() => toast.dismiss(t)} />, {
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

function RoomChallengeToast({ challenge, go, close }: { challenge: ChallengeView; go: Go; close: () => void }) {
  const trpc = useTRPC();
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
    <ChallengeToast
      challenge={challenge}
      busy={accept.isPending || decline.isPending}
      onAccept={() => accept.mutate({ id: challenge.id })}
      onDecline={() => (challenge.to ? decline.mutate({ id: challenge.id }) : close())}
    />
  );
}
