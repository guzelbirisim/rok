import type { GameRecord, PlayerInfo, ProfileActivity, ProfileSummary, WinLossRecord } from '@rok/shared';
import { and, count, desc, eq, gte, isNotNull } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { gameParticipants, games } from '../../db/schema';
import type { ChesscomService } from '../chesscom/service';
import type { UsersService } from '../users/service';

const DAY_MS = 24 * 60 * 60_000;

export interface ProfileServiceDeps {
  db: Db;
  users: UsersService;
  chesscom: ChesscomService;
  now?: () => number;
}

const emptyRecord = (): WinLossRecord => ({ games: 0, wins: 0, losses: 0, draws: 0 });

function sideOf(userId: string, p: PlayerInfo): boolean {
  if (p.kind === 'user') return p.user.id === userId;
  if (p.kind === 'team') return p.members.some((m) => m.id === userId);
  return false;
}

/** Adds one finished game to `record` from `userId`'s point of view. */
function tally(record: WinLossRecord, game: Pick<GameRecord, 'white' | 'black' | 'result'>, userId: string): void {
  const white = sideOf(userId, game.white);
  record.games++;
  if (game.result === '1/2-1/2') record.draws++;
  else if ((game.result === '1-0') === white) record.wins++;
  else record.losses++;
}

/** Public profile: who someone is and how they've been playing on Rok. */
export class ProfileService {
  private readonly db: Db;
  private readonly users: UsersService;
  private readonly chesscom: ChesscomService;
  private readonly now: () => number;

  constructor(deps: ProfileServiceDeps) {
    this.db = deps.db;
    this.users = deps.users;
    this.chesscom = deps.chesscom;
    this.now = deps.now ?? (() => Date.now());
  }

  /** `viewerGuild`: the Discord server the viewer is in, for the record there. */
  summary(userId: string, viewerGuild: string | null): ProfileSummary | null {
    const user = this.users.get(userId);
    if (!user) return null;
    return { user, chesscom: this.chesscom.getLink(userId), ...this.records(userId, viewerGuild), activity: this.activity(userId) };
  }

  /** Games with a result the user played themselves, split into vs people and vs the computer. */
  private records(userId: string, viewerGuild: string | null): Pick<ProfileSummary, 'vsPeople' | 'vsPeopleHere' | 'vsComputer'> {
    const rows = this.db
      .select({ white: games.white, black: games.black, result: games.result, guildId: games.guildId })
      .from(gameParticipants)
      .innerJoin(games, eq(games.id, gameParticipants.gameId))
      .where(and(eq(gameParticipants.userId, userId), isNotNull(games.result)))
      .all();
    const out = { vsPeople: emptyRecord(), vsPeopleHere: viewerGuild ? emptyRecord() : null, vsComputer: emptyRecord() };
    for (const game of rows) {
      const white = sideOf(userId, game.white);
      // Saved or imported games where the user only owns the record don't count.
      if (!white && !sideOf(userId, game.black)) continue;
      const opponent = white ? game.black : game.white;
      if (opponent.kind === 'ai') tally(out.vsComputer, game, userId);
      else if (opponent.kind === 'user' || opponent.kind === 'team') {
        tally(out.vsPeople, game, userId);
        if (out.vsPeopleHere && game.guildId === viewerGuild) tally(out.vsPeopleHere, game, userId);
      }
    }
    return out;
  }

  private activity(userId: string): ProfileActivity {
    const now = this.now();
    const since = (ms: number) =>
      this.db
        .select({ n: count() })
        .from(gameParticipants)
        .where(and(eq(gameParticipants.userId, userId), gte(gameParticipants.endedAt, now - ms)))
        .get()!.n;
    const last = this.db
      .select({ endedAt: gameParticipants.endedAt })
      .from(gameParticipants)
      .where(eq(gameParticipants.userId, userId))
      .orderBy(desc(gameParticipants.endedAt))
      .limit(1)
      .get();
    const total = this.db.select({ n: count() }).from(gameParticipants).where(eq(gameParticipants.userId, userId)).get()!.n;
    return { total, last7Days: since(7 * DAY_MS), last30Days: since(30 * DAY_MS), lastPlayedAt: last?.endedAt ?? null };
  }
}
