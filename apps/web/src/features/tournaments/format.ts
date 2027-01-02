import type { I18n, MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { OPEN_COMMUNITY, type PairingResult, type PairingView, type TournamentFormat, type TournamentStatus } from '@rok/shared';
import type { IllustrationName } from '@/assets/illustrations';
import { parseRoomCode } from '../play/search';

export const FORMAT_LABEL: Record<TournamentFormat, MessageDescriptor> = { arena: msg`Arena`, roundRobin: msg`Round robin` };
export const FORMAT_ART: Record<TournamentFormat, IllustrationName> = { arena: 'fire', roundRobin: 'crossedSwords' };

export const STATUS_LABEL: Record<TournamentStatus, MessageDescriptor> = {
  waiting: msg`Starting soon`,
  running: msg`Live`,
  finishing: msg`Last games`,
  finished: msg`Finished`,
};

/** A tournament's name; the Open Arena has one in every language instead of a host's. */
export function tournamentName(t: { name: string; communityId: string }, i18n: I18n): string {
  return t.communityId === OPEN_COMMUNITY ? i18n._(msg`Open Arena`) : t.name;
}

/** "1 pt", "2½ pts". */
export function pointsLabel(points: number): MessageDescriptor {
  const score = formatPoints(points);
  return points === 1 ? msg`${score} pt` : msg`${score} pts`;
}

/**
 * A tournament's community against the room this tab is in (`snapshotCommunityId`, null until its
 * snapshot arrives). `ready`: joining works, from any room of that community (in Discord, any channel
 * of the server and any launch). `elsewhere`: the tab's room belongs to another community.
 * `switchCode`: the website room code to enter, null inside Discord (an Activity can't hop rooms) or
 * for Discord tournaments.
 */
export function roomStanding(
  communityId: string,
  snapshotCommunityId: string | null,
  inDiscord: boolean,
): { ready: boolean; elsewhere: boolean; switchCode: string | null } {
  // Everyone may join the Open Arena, from any room or none.
  if (communityId === OPEN_COMMUNITY) return { ready: true, elsewhere: false, switchCode: null };
  // A website room is its own community.
  const code = communityId.startsWith('w:') ? communityId.slice(2) : null;
  return {
    ready: snapshotCommunityId === communityId,
    elsewhere: snapshotCommunityId !== null && snapshotCommunityId !== communityId,
    switchCode: !inDiscord && code ? parseRoomCode(code) : null,
  };
}

/** 2.5 → "2½", 0.5 → "½". */
export function formatPoints(points: number): string {
  const whole = Math.floor(points);
  const half = points - whole >= 0.5;
  if (!half) return String(whole);
  return whole === 0 ? '½' : `${whole}½`;
}

/** Countdown text: "1:02:03", "4:05", "0:00". */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** When a tournament starts, in local time: "In 4:05" within the hour, "18:00" later today, "Sun 18:00" after that. */
export function startTimeLabel(startsAt: number, now: number, i18n: I18n): string {
  if (startsAt - now <= 3_600_000) {
    const countdown = formatCountdown(startsAt - now);
    return i18n._(msg`In ${countdown}`);
  }
  const d = new Date(startsAt);
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (d.toDateString() === new Date(now).toDateString()) return time;
  return `${i18n.date(d, { weekday: 'short' })} ${time}`;
}

export interface CrossCell {
  /** "1", "½", "0"; null while unplayed. */
  score: string | null;
  /** The game is being played right now. */
  live: boolean;
  /** Decided by the tournament, not on the board. */
  forfeit: boolean;
  sessionId: string | null;
}

/** What `player` scored from a pairing result, or null if it doesn't count. */
export function scoreFor(result: PairingResult | null, white: boolean): string | null {
  switch (result) {
    case 'draw':
      return '½';
    case 'doubleForfeit':
      return '0';
    case 'white':
      return white ? '1' : '0';
    case 'black':
      return white ? '0' : '1';
    default:
      return null;
  }
}

/** Round robin crosstable cell for `row` against `col`. */
export function crossCell(pairings: PairingView[], row: string, col: string): CrossCell {
  const game = pairings.find(
    (p) => p.black !== null && ((p.white.id === row && p.black.id === col) || (p.white.id === col && p.black.id === row)),
  );
  if (!game) return { score: null, live: false, forfeit: false, sessionId: null };
  return {
    score: scoreFor(game.result, game.white.id === row),
    live: game.result === null && game.sessionId !== null,
    forfeit: game.forfeit,
    sessionId: game.sessionId,
  };
}
