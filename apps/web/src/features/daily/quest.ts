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

/** "kai, mira and lou" (or "kai and 4 more" past `max` names). */
export function namesList(names: readonly string[], max = 3): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length > max) return `${names.slice(0, max - 1).join(', ')} and ${names.length - max + 1} more`;
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** Line under the welcome card: who already cleared today's quest; null when nobody has. */
export function clearedLine(rows: readonly PartyRow[]): string | null {
  const names = rows.filter((r) => r.state === 'clear').map((r) => r.user.name);
  if (names.length === 0) return null;
  return `${namesList(names)} already cleared today's quest`;
}

/** "3 friends cleared it" for the phone's party chips. */
export function clearedCount(rows: readonly PartyRow[]): string | null {
  const n = rows.filter((r) => r.state === 'clear').length;
  if (n === 0) return null;
  return `${n} ${n === 1 ? 'friend' : 'friends'} cleared it`;
}

/** A server board where nobody has played yet, so the first quest there gets its own welcome (canvas 37). */
export function isFirstInServer(board: DailyLeaderboard | undefined): boolean {
  return board?.scope === 'guild' && board.entries.length === 0 && board.playing.length === 0 && (board.serverStreak?.days ?? 0) === 0;
}

/** "11 moves left for 3 stars". */
export function starsOnTrackText(track: { stars: number; movesLeft: number }): string {
  if (track.stars === 0) return 'No stars left. Win anyway!';
  const moves = `${track.movesLeft} ${track.movesLeft === 1 ? 'move' : 'moves'}`;
  return `${moves} left for ${track.stars} ${track.stars === 1 ? 'star' : 'stars'}`;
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
export function podiumFooter(board: DailyLeaderboard, meId: string | null): string {
  const others = (u: PublicUser) => u.id !== meId;
  const missed = board.entries.filter((e) => e.status === 'failed' && others(e.user)).map((e) => e.user.name);
  const playing = board.playing.filter(others).map((u) => u.name);
  const parts: string[] = [];
  if (missed.length > 0) parts.push(`${namesList(missed)} missed`);
  if (playing.length > 0) parts.push(`${namesList(playing)} ${playing.length === 1 ? 'is' : 'are'} still playing`);
  return parts.join(' · ');
}

/** The bot lost at least this much health on one move: worth a "Great move!" sticker. */
export const GREAT_MOVE_DROP = 10;

/** The move budget bar's ticks: used or not, and whether a star is lost before this move (move 26 and 41 with [25, 40]). */
export function budgetTicks(used: number, max: number, starMoves: readonly number[]): { used: boolean; starLine: boolean }[] {
  return Array.from({ length: max }, (_, i) => ({ used: i < used, starLine: starMoves.includes(i) }));
}
