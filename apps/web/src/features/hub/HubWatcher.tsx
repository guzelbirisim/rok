import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import type { HubView, InviteView } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { playSound } from '@/lib/sound';
import { track } from '@/lib/telemetry';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useIsCompact } from '@/stores/layout';
import { useSession } from '@/stores/session';
import { ChallengeToast } from '../play/ChallengeToast';
import { WarningDialog } from '../safety/WarningDialog';
import { useAutoOpenSession, useOpenSession } from '../session/openSession';
import { useHub } from './HubProvider';
import { MatchDialog } from './MatchDialog';
import { offerEnding } from './search';

/**
 * Mounted once in the root layout (a lazy chunk). Shows a found opponent and a maintainer's warning, pops up
 * challenges from people in other rooms, and takes you to your game the moment it starts, whatever screen you're on.
 */
export default function HubWatcher() {
  const { i18n } = useLingui();
  const { hub } = useHub();
  const me = useSession((s) => s.user);
  const openSession = useOpenSession();
  const autoOpen = useAutoOpenSession();
  const last = useRef<HubView | null>(null);
  const compact = useIsCompact();

  useEffect(() => {
    if (!hub || !me) {
      last.current = null;
      return;
    }
    const before = last.current;
    last.current = hub;

    const open = new Set(hub.invites.map((v) => v.id));
    for (const { id } of before?.invites ?? []) if (!open.has(id)) toast.dismiss(id);
    for (const invite of hub.invites) {
      // Nobody gets pulled out of a game: while you play, challenges wait on the Friends page.
      if (invite.to.id !== me.id || hub.sessionId || before?.invites.some((v) => v.id === invite.id)) continue;
      playSound('notify');
      toast.custom((id) => <InviteToast invite={invite} go={openSession} close={() => toast.dismiss(id)} />, {
        id: invite.id,
        duration: invite.expiresAt - hub.serverNow,
        // An open dialog turns pointer events off on <body>; the pop-up keeps its own (see PlayWatcher).
        className: 'pointer-events-auto',
      });
    }

    // The first view after opening Rok never jumps: the bar offers the way back instead.
    if (before && hub.sessionId && hub.sessionId !== before.sessionId) {
      void autoOpen(hub.sessionId).then((opened) => {
        if (opened) playSound('gameStart');
      });
    }

    const ending = offerEnding(before?.search ?? null, hub.search, hub.sessionId !== null);
    if (ending === 'again' && before?.search?.offer?.youReady) toast(i18n._(msg`They didn't answer. Still looking!`));
    if (ending === 'missed' && !before?.search?.offer?.youReady && before?.search?.offer && before.search.offer.deadlineAt <= hub.serverNow)
      toast(i18n._(msg`You missed that game, so the search stopped.`));
  }, [hub, me, openSession, autoOpen, i18n]);

  const offer = hub?.search?.offer;
  if (offer) return <MatchDialog key={offer.id} offer={offer} />;
  // Never in the middle of a game, and not in picture-in-picture, where it wouldn't fit.
  const warning = hub?.sessionId || compact ? null : hub?.warning;
  return warning ? <WarningDialog key={warning.id} warning={warning} /> : null;
}

/** A challenge from outside the room, in the same pop-up as the room's. */
function InviteToast({ invite, go, close }: { invite: InviteView; go: (id: string) => void; close: () => void }) {
  const trpc = useTRPC();
  const { mode } = invite.setup;
  const onError = (err: unknown) => toast.error(errorMessage(err));
  const accept = useMutation(
    trpc.friends.accept.mutationOptions({
      onSuccess: ({ sessionId }) => {
        close();
        track('challenge', { action: 'accepted', mode });
        go(sessionId);
      },
      onError,
    }),
  );
  const decline = useMutation(
    trpc.friends.close.mutationOptions({
      onSuccess: () => {
        track('challenge', { action: 'declined', mode });
        close();
      },
      onError,
    }),
  );
  return (
    <ChallengeToast
      challenge={invite}
      busy={accept.isPending || decline.isPending}
      onAccept={() => accept.mutate({ id: invite.id })}
      onDecline={() => decline.mutate({ id: invite.id })}
    />
  );
}
