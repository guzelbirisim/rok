import { z } from 'zod';
import type { RatingValue } from './rating';
import type { ModeId, ModeSetup } from './sessions';
import type { PublicUser } from './users';

const userIdSchema = z.string().min(1).max(32);

/** Discord caps a friends list at 1,000. */
export const MAX_FRIENDS = 1_000;

/**
 * How many hex characters of SHA-256(user id) the friends lookup sends. Short on purpose: thousands of Discord
 * accounts share each one, so the id of a friend who doesn't play Rok never leaves the page. The server answers with every
 * Rok player behind the prefix, and the page keeps the ones that really are friends.
 */
export const FRIEND_PREFIX_CHARS = 4;

export const friendLookupSchema = z.object({
  prefixes: z.array(z.string().regex(/^[0-9a-f]{4}$/)).max(MAX_FRIENDS),
});

/**
 * Whose list to follow: the Discord friends the page found (`ids`, used for the answer and never kept), or null for
 * the people you've played with.
 */
export const friendIdsSchema = z.array(userIdSchema).max(MAX_FRIENDS).nullable();

export type FriendStatus = { kind: 'online' } | { kind: 'playing'; mode: ModeId; sessionId: string } | { kind: 'offline' };

export interface FriendRow {
  user: PublicUser;
  status: FriendStatus;
  /** Online, free, and takes challenges. */
  canChallenge: boolean;
}

/** `friends.watch`: playing first, then online, then offline; by name within each. */
export interface FriendsView {
  rows: FriendRow[];
  online: number;
}

/** A challenge to someone who may be in another server or on the website: the game belongs to no room. */
export interface InviteView {
  id: string;
  from: PublicUser;
  to: PublicUser;
  setup: ModeSetup;
  createdAt: number;
  expiresAt: number;
}

/** What a player chose about how others see and reach them. */
export interface PlayerPrefs {
  /** The level picked before the first rated game; null until picked. */
  startLevel: StartLevel | null;
  /** Nothing rated yet, so the level can still be picked or changed. */
  canPickLevel: boolean;
  hideFromBoard: boolean;
  hideOnline: boolean;
  noInvites: boolean;
}

/** Where a new player's ratings start. The rating still says "?" until a few games settle it. */
export const START_LEVELS = { new: 500, casual: 800, club: 1200, strong: 1600 } as const;
export type StartLevel = keyof typeof START_LEVELS;
export const startLevelSchema = z.enum(['new', 'casual', 'club', 'strong']);

export const setPrefsSchema = z
  .object({ startLevel: startLevelSchema, hideFromBoard: z.boolean(), hideOnline: z.boolean(), noInvites: z.boolean() })
  .partial();
export type SetPrefsInput = z.infer<typeof setPrefsSchema>;

/** Fixed reasons only: Rok has no free text to moderate. */
export const REPORT_REASONS = ['engine', 'stalling', 'quitting', 'losing', 'name'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const reportSchema = z.object({
  userId: userIdSchema,
  reason: z.enum(REPORT_REASONS),
  /** The game it's about. */
  gameId: userIdSchema.nullable(),
  /** Also never get paired with them again. */
  block: z.boolean(),
});
export type ReportInput = z.infer<typeof reportSchema>;

/** Suspension lengths a maintainer can pick, in days; null is until lifted. */
export const SUSPEND_DAYS = [1, 7, 30] as const;

export interface ReportedPlayer {
  user: PublicUser;
  reports: { id: number; reason: ReportReason; gameId: string | null; by: PublicUser; createdAt: number }[];
  /** Earlier warnings, newest first. */
  warnings: { reason: ReportReason; createdAt: number }[];
  suspension: Suspension | null;
}

/** A friendly word from the maintainers before anything worse. */
export interface PlayerWarning {
  id: number;
  reason: ReportReason;
}

export interface Suspension {
  /** Null: until a maintainer lifts it. */
  until: number | null;
  reason: ReportReason;
}

export interface MatchmakingStats {
  days: number;
  searches: number;
  /** Searches that ended in a game. */
  played: number;
  /** Half of the searches that found a game waited less than this. */
  medianWaitMs: number | null;
  games: number;
  /** Games a player walked out of, or that were called off before both moved. */
  abandoned: number;
  searchingNow: number;
  online: number;
}

/** maintain.overview: only for the Discord ids in MAINTAINER_IDS. */
export interface MaintainView {
  matchmakingOn: boolean;
  stats: MatchmakingStats;
  /** Players with open reports, most reported first. */
  reported: ReportedPlayer[];
  suspended: { user: PublicUser; suspension: Suspension }[];
}

/** A rating plus the count of games behind it, as friends lists show them. */
export type FriendRating = RatingValue & { games: number };
