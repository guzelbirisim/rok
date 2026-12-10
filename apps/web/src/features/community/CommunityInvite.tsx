import type { CommunityCardPlace } from '@rok/shared';
import { useQuery } from '@tanstack/react-query';
import { useLayoutEffect, useState } from 'react';
import { COMMUNITY_INVITE } from '@/lib/links';
import { localStore } from '@/lib/storage';
import { track } from '@/lib/telemetry';
import { useTRPC } from '@/lib/trpc';
import { useIsCompact } from '@/stores/layout';
import { useSession } from '@/stores/session';
import { JoinServerCard } from '@/ui/kit/JoinServerCard';
import {
  cardAllowed,
  isFirstWin,
  type MembershipAnswer,
  markDismissed,
  markJoined,
  markShown,
  readCardState,
  writeCardState,
} from './joinCard';

/** Matches the server's shortest cache (not-member answers), so a fresh join is noticed about as soon as it can be. */
const MEMBERSHIP_STALE_MS = 2 * 60_000;

/**
 * What showed this visit, by place: the occasion (a game id) it showed for. A remount (a layout switch moving the
 * result panel) shows it again without counting it twice, and the first-win card stays on its own game.
 */
const shownThisVisit = new Map<CommunityCardPlace, string>();

export interface CommunityInviteProps {
  place: CommunityCardPlace;
  form: 'card' | 'row';
  /** What it's shown for (a game id), for places that show once. */
  occasion?: string;
  className?: string;
}

/** Whether the signed-in player is in the Rok server; `loading` until known, `unknown` signed out or when the check failed. */
function useMembership(enabled: boolean): MembershipAnswer {
  const trpc = useTRPC();
  const status = useSession((s) => s.status);
  const query = useQuery({
    ...trpc.community.membership.queryOptions(),
    enabled: enabled && status === 'signedIn',
    staleTime: MEMBERSHIP_STALE_MS,
    retry: false,
  });
  if (status === 'loading') return 'loading';
  if (status !== 'signedIn') return 'unknown';
  if (query.isPending) return 'loading';
  return query.data ?? 'unknown';
}

/**
 * The "Join the Rok server" invite at one place, when the rules in `joinCard.ts` allow it: never in
 * picture-in-picture, never for members, and not after Join or a recent dismissal.
 */
export function CommunityInvite({ place, form, occasion = '', className }: CommunityInviteProps) {
  const compact = useIsCompact();
  const enabled = COMMUNITY_INVITE !== null && !compact;
  const membership = useMembership(enabled);
  // Decided once the membership answer is in, so later changes to the saved state don't make it blink.
  const [open, setOpen] = useState<boolean | null>(null);

  // Before paint, so a panel that shows with the invite never draws a frame without it.
  useLayoutEffect(() => {
    if (open !== null || !enabled || membership === 'loading') return;
    if (shownThisVisit.get(place) === occasion) {
      setOpen(membership !== 'member');
      return;
    }
    const now = Date.now();
    const state = readCardState(localStore);
    if (!cardAllowed(place, state, membership, now)) {
      setOpen(false);
      return;
    }
    const shown = markShown(state, place, now);
    writeCardState(localStore, shown.state);
    if (shown.count) track('community_card', { action: 'shown', place });
    shownThisVisit.set(place, occasion);
    setOpen(true);
  }, [open, enabled, membership, place, occasion]);

  if (!open || !enabled || membership === 'member') return null;
  return (
    <JoinServerCard
      form={form}
      className={className}
      onJoin={() => {
        writeCardState(localStore, markJoined(readCardState(localStore), Date.now()));
        track('community_card', { action: 'joined', place });
        shownThisVisit.delete(place);
        setOpen(false);
      }}
      onDismiss={() => {
        writeCardState(localStore, markDismissed(readCardState(localStore), Date.now()));
        track('community_card', { action: 'dismissed', place });
        shownThisVisit.delete(place);
        setOpen(false);
      }}
    />
  );
}

/**
 * Whether the game just won was the player's first win ever: their first-win achievement unlocked moments ago.
 * Call it from the game screen as soon as the win is in (and stored, for computer games), so this and the
 * membership lookup run during the final position's pause and the result panel shows with the invite already in
 * place, instead of growing under a board that has been fitted.
 */
export function useFirstWin(won: boolean): boolean {
  const trpc = useTRPC();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const compact = useIsCompact();
  const enabled = won && signedIn && COMMUNITY_INVITE !== null && !compact;
  useMembership(enabled);
  // Fetched fresh: the win just counted. An unlock refetches it too (AchievementWatcher invalidates the list).
  const list = useQuery({ ...trpc.achievements.list.queryOptions(), enabled, refetchOnMount: 'always' });
  const unlockedAt = list.data?.find((a) => a.id === 'first-win')?.unlockedAt;
  const [first, setFirst] = useState(false);
  if (!first && enabled && isFirstWin(unlockedAt, Date.now())) setFirst(true);
  return first;
}

/** The invite on a won game's result when `useFirstWin` said so (and again if the panel remounts this visit). */
export function FirstWinInvite({ occasion, first, className }: { occasion: string; first: boolean; className?: string }) {
  if (!first && shownThisVisit.get('first_win') !== occasion) return null;
  return <CommunityInvite place="first_win" form="row" occasion={occasion} className={className} />;
}
