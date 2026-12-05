import type { I18n } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';
import type { DailyLeaderboard, DailyLeaderboardEntry, PublicUser } from '@rok/shared';

/** How a friend is doing on today's quest, as the party panel shows it. */
export type PartyState = 'clear' | 'missed' | 'playing';

export interface PartyRow {
  user: PublicUser;
  state: PartyState;
}

/** Today's party: who finished (in the board's order) and who is still playing, without you. */
export function partyRows(board: DailyLeaderboard, meId: string | null): PartyRow[] {
  const done = board.entries.map((e): PartyRow => ({ user: e.user, state: e.status === 'won' ? 'clear' : 'missed' }));
  const playing = board.playing.map((user): PartyRow => ({ user, state: 'playing' }));
  return [...done, ...playing].filter((r) => r.user.id !== meId);
}

/** "a, b and c" in the page language. English drops the comma before "and", like the rest of the copy. */
export function joinList(i18n: I18n, items: readonly string[]): string {
  return new Intl.ListFormat(i18n.locale === 'en' ? 'en-GB' : i18n.locale, { type: 'conjunction' }).format(items);
}

/** "kai, mira and lou" (or "kai and 4 more" past `max` names), in the page's language. */
export function namesList(i18n: I18n, names: readonly string[], max = 3): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length <= max) return joinList(i18n, names);
  const count = names.length - max + 1;
  const more = i18n._(msg`${count} more`);
  return joinList(i18n, [...names.slice(0, max - 1), more]);
}

/** Line under the welcome card: who already cleared today's quest; null when nobody has. */
export function clearedLine(i18n: I18n, rows: readonly PartyRow[]): string | null {
  const cleared = rows.filter((r) => r.state === 'clear').map((r) => r.user.name);
  if (cleared.length === 0) return null;
  const names = namesList(i18n, cleared);
  return i18n._(msg`${names} already cleared today's quest`);
}

/** A server board where nobody has played yet, so the first quest there gets its own welcome (canvas 37). */
export function isFirstInServer(board: DailyLeaderboard | undefined): boolean {
  return board?.scope === 'guild' && board.entries.length === 0 && board.playing.length === 0 && (board.serverStreak?.days ?? 0) === 0;
}

/** "11 moves left for 3 stars". */
export function starsOnTrackText(i18n: I18n, track: { stars: number; movesLeft: number }): string {
  if (track.stars === 0) return i18n._(msg`No stars left. Win anyway!`);
  const moves = i18n._(msg`${plural(track.movesLeft, { one: '# move', other: '# moves' })}`);
  const stars = i18n._(msg`${plural(track.stars, { one: '# star', other: '# stars' })}`);
  return i18n._(msg`${moves} left for ${stars}`);
}

/** The top three for the podium, drawn 2nd, 1st, 3rd from left to right. Wins only. */
export function podium(entries: readonly DailyLeaderboardEntry[]): { entry: DailyLeaderboardEntry; place: 1 | 2 | 3 }[] {
  const [first, second, third] = entries.filter((e) => e.status === 'won' && e.rank !== null);
  const out: { entry: DailyLeaderboardEntry; place: 1 | 2 | 3 }[] = [];
  if (second) out.push({ entry: second, place: 2 });
  if (first) out.push({ entry: first, place: 1 });
  if (third) out.push({ entry: third, place: 3 });
  return out;
}

/** The line under the podium: who missed and who is still playing ("lou missed · sam is still playing"). */
export function podiumFooter(i18n: I18n, board: DailyLeaderboard, meId: string | null): string {
  const others = (u: PublicUser) => u.id !== meId;
  const missed = board.entries.filter((e) => e.status === 'failed' && others(e.user)).map((e) => e.user.name);
  const playing = board.playing.filter(others).map((u) => u.name);
  const parts: string[] = [];
  if (missed.length > 0) {
    const names = namesList(i18n, missed);
    parts.push(i18n._(msg`${plural(missed.length, { one: `${names} missed`, other: `${names} missed` })}`));
  }
  if (playing.length > 0) {
    const names = namesList(i18n, playing);
    parts.push(i18n._(msg`${plural(playing.length, { one: `${names} is still playing`, other: `${names} are still playing` })}`));
  }
  return parts.join(' · ');
}

/** The bot lost at least this much health on one move: worth a "Great move!" sticker. */
export const GREAT_MOVE_DROP = 10;

/** The move budget bar's ticks: used or not, and whether a star is lost before this move (move 26 and 41 with [25, 40]). */
export function budgetTicks(used: number, max: number, starMoves: readonly number[]): { used: boolean; starLine: boolean }[] {
  return Array.from({ length: max }, (_, i) => ({ used: i < used, starLine: starMoves.includes(i) }));
}
