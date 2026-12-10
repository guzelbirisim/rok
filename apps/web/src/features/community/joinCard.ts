import type { CommunityCardPlace, CommunityMembership } from '@rok/shared';
import type { SafeStorage } from '@/lib/storage';

/** This device's memory of the "Join the Rok server" invite, in one local storage key. */
export const CARD_KEY = 'chessdc.communityCard';

/** After a dismissal the invite stays away this long (except on the You page). */
export const DISMISS_MS = 14 * 24 * 3600_000;
/** After tapping Join it stays away this long everywhere, in case they didn't finish joining. */
export const JOINED_MS = 30 * 24 * 3600_000;
/** A first-win achievement this fresh means the game just finished was the first win. */
export const FIRST_WIN_FRESH_MS = 15 * 60_000;

export interface CardState {
  dismissedAt?: number;
  joinedAt?: number;
  /** The first-win card showed (or was ruled out by a dismissal): it never comes back. */
  firstWinDone?: boolean;
  /** The local day each place last counted as shown, so `shown` is sent once a day per place. */
  shownOn?: Partial<Record<CommunityCardPlace, string>>;
}

/** The membership answer as the card reads it: still loading, or what the server said. */
export type MembershipAnswer = CommunityMembership | 'loading';

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** Reads the saved state; anything missing or broken reads as a device that never saw the card. */
export function readCardState(store: SafeStorage): CardState {
  let raw: unknown;
  try {
    raw = JSON.parse(store.get(CARD_KEY) ?? '{}');
  } catch {
    return {};
  }
  if (typeof raw !== 'object' || raw === null) return {};
  const r = raw as Record<string, unknown>;
  const shownOn: CardState['shownOn'] = {};
  if (typeof r.shownOn === 'object' && r.shownOn !== null) {
    for (const [place, day] of Object.entries(r.shownOn)) if (typeof day === 'string') shownOn[place as CommunityCardPlace] = day;
  }
  return { dismissedAt: num(r.dismissedAt), joinedAt: num(r.joinedAt), firstWinDone: r.firstWinDone === true || undefined, shownOn };
}

export function writeCardState(store: SafeStorage, state: CardState): void {
  store.set(CARD_KEY, JSON.stringify(state));
}

/**
 * Whether the invite may show at `place`. Never for members, nor while the server is being asked (so it doesn't
 * flash), nor for 30 days after Join. A dismissal hides it for 14 days, except the You page row, which stays.
 * `unknown` (Discord couldn't say, or signed out) shows it.
 */
export function cardAllowed(place: CommunityCardPlace, state: CardState, membership: MembershipAnswer, now: number): boolean {
  if (membership === 'member' || membership === 'loading') return false;
  if (state.joinedAt !== undefined && now - state.joinedAt < JOINED_MS) return false;
  if (place === 'you') return true;
  if (place === 'first_win' && state.firstWinDone) return false;
  return state.dismissedAt === undefined || now - state.dismissedAt >= DISMISS_MS;
}

/** Whether the win just shown was the player's first ever: their first-win achievement unlocked moments ago. */
export function isFirstWin(firstWinUnlockedAt: number | null | undefined, now: number): boolean {
  return firstWinUnlockedAt != null && now - firstWinUnlockedAt < FIRST_WIN_FRESH_MS;
}

/** The device's local day, `2026-12-10`. */
export function dayOf(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The card came on screen: the state to save, and whether this counts as `shown` (once per place a day). */
export function markShown(state: CardState, place: CommunityCardPlace, now: number): { state: CardState; count: boolean } {
  const day = dayOf(now);
  const count = state.shownOn?.[place] !== day;
  return {
    state: { ...state, shownOn: { ...state.shownOn, [place]: day }, ...(place === 'first_win' && { firstWinDone: true }) },
    count,
  };
}

export function markDismissed(state: CardState, now: number): CardState {
  return { ...state, dismissedAt: now, firstWinDone: true };
}

export function markJoined(state: CardState, now: number): CardState {
  return { ...state, joinedAt: now };
}
