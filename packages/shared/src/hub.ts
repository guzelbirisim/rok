import { z } from 'zod';
import type { TimeControl } from './games';
import type { RatingValue } from './rating';
import type { InviteView, PlayerWarning, Suspension } from './social';
import type { TournamentSummary } from './tournaments';
import type { PublicUser } from './users';

/** The clocks Find an opponent plays, all rated Classic. */
export const MATCH_TIMES = {
  '3+2': { initialMs: 3 * 60_000, incrementMs: 2_000 },
  '5+0': { initialMs: 5 * 60_000, incrementMs: 0 },
  '10+0': { initialMs: 10 * 60_000, incrementMs: 0 },
} as const satisfies Record<string, TimeControl>;
export type MatchTime = keyof typeof MATCH_TIMES;

export const searchSchema = z.object({
  /** Any of these clocks is fine: the more, the sooner there's a game. */
  times: z
    .array(z.enum(['3+2', '5+0', '10+0']))
    .min(1)
    .max(3)
    .refine((t) => new Set(t).size === t.length),
});

/** Discord messages a player can ask for. */
export type ReminderKind = 'arena' | 'opponent';
export type RemindersView = Record<ReminderKind, boolean>;
export const setReminderSchema = z.object({ kind: z.enum(['arena', 'opponent']), on: z.boolean() });

/** Both players have this long to say they're ready. */
export const MATCH_CONFIRM_MS = 15_000;
/** After this long without an opponent, a game against the computer is offered too. */
export const MATCH_COMPUTER_AFTER_MS = 30_000;

/** An opponent was found; the game starts once both are ready. */
export interface MatchOffer {
  id: string;
  time: MatchTime;
  opponent: PublicUser;
  /** Both players' Everyone ratings at this speed. */
  rating: RatingValue;
  opponentRating: RatingValue;
  youReady: boolean;
  opponentReady: boolean;
  deadlineAt: number;
}

export interface SearchView {
  times: MatchTime[];
  since: number;
  /** How far an opponent's rating may be from yours by now; null: any rating. */
  range: number | null;
  offer: MatchOffer | null;
}

/** Everything about you that follows you around Rok, whatever room you're in (`hub.watch`). */
export interface HubView {
  /** People with Rok open right now, in Discord and on the website. */
  online: number;
  /** The game you're playing. */
  sessionId: string | null;
  search: SearchView | null;
  /** Find an opponent is open (maintainers can close it). */
  matchmakingOn: boolean;
  /** You missed or turned down a few games in a row: searching opens again then. */
  searchPausedUntil: number | null;
  suspension: Suspension | null;
  /** A maintainer's warning you haven't read yet. */
  warning: PlayerWarning | null;
  /** Challenges to and from you that aren't tied to a room. */
  invites: InviteView[];
  /** The Open Arena being played, else the next one. */
  arena: TournamentSummary | null;
  /** You may open the maintainer page. */
  maintainer: boolean;
  /** Server time, for countdowns. */
  serverNow: number;
}
