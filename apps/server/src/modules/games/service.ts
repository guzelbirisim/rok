import { type ParsedPgn, parsePgn, positionOutcome, replayMoves } from '@rok/rules';
import type { GameOrigin, GameRecord, GameSummary, PlayerInfo, PublicUser, QuestStars, SaveGameInput } from '@rok/shared';
import { and, desc, eq, getTableColumns, lt, or, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { UserError } from '../../i18n';
import { newId } from '../../platform/ids';
import { gameParticipants, games } from './schema';

export type NewGameRecord = Omit<GameRecord, 'id'> & {
  ownerId?: string | null;
  /** Board index within a multi-board session; 0 for single-board modes. */
  sessionBoard?: number;
  /** The owner's own id for a non-live game; recording the same (owner, clientId) twice returns the first record. */
  clientId?: string | null;
};

type GameRow = typeof games.$inferSelect;

// Lists never read the replay itself (it can be large), only how many moves it holds.
const { replay: _replay, ...summaryColumns } = getTableColumns(games);
const listColumns = { ...summaryColumns, replayMoves: sql<number | null>`json_array_length(${games.replay}, '$.moves')` };
type SummaryRow = Omit<GameRow, 'replay'> & { replayMoves: number | null };

function toRecord(r: GameRow): GameRecord {
  return {
    id: r.id,
    mode: r.mode,
    origin: r.origin,
    white: r.white,
    black: r.black,
    timeControl: r.timeControl,
    initialFen: r.initialFen,
    moves: r.moves ? r.moves.split(' ') : [],
    moveTimes: r.moveTimes,
    result: r.result,
    termination: r.termination,
    source: r.source,
    sessionId: r.sessionId,
    guildId: r.guildId,
    createdAt: r.createdAt,
    endedAt: r.endedAt,
    ...(r.meta && { meta: r.meta }),
    ...(r.replay && { replay: r.replay }),
  };
}

function toSummary(r: SummaryRow): GameSummary {
  return {
    id: r.id,
    mode: r.mode,
    origin: r.origin,
    white: r.white,
    black: r.black,
    timeControl: r.timeControl,
    result: r.result,
    termination: r.termination,
    moveCount: r.replayMoves ?? (r.moves ? r.moves.split(' ').length : 0),
    endedAt: r.endedAt,
    ...(r.meta && { meta: r.meta }),
  };
}

function userIdsOf(p: PlayerInfo): string[] {
  if (p.kind === 'user') return [p.user.id];
  if (p.kind === 'team') return p.members.map((m) => m.id);
  return [];
}

/** Stored standard-board games (replays, review, sharing). */
export class GamesService {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  /**
   * Stores a finished game. Idempotent per live session board, and per owner + client id for saved
   * games: recording either twice returns the first record.
   */
  record(input: NewGameRecord): GameRecord {
    const { ownerId = null, sessionBoard = 0, clientId = null, moves, ...rest } = input;
    const seated = input.meta?.seats?.flatMap((s) => userIdsOf(s.player)) ?? [];
    const participants = new Set([...userIdsOf(input.white), ...userIdsOf(input.black), ...seated, ...(ownerId ? [ownerId] : [])]);
    return this.db.transaction((tx) => {
      const same = input.sessionId
        ? and(eq(games.sessionId, input.sessionId), eq(games.sessionBoard, sessionBoard))
        : ownerId && clientId
          ? and(eq(games.ownerId, ownerId), eq(games.clientId, clientId))
          : undefined;
      if (same) {
        const existing = tx.select().from(games).where(same).get();
        if (existing) return toRecord(existing);
      }
      const id = newId();
      tx.insert(games)
        .values({ ...rest, id, moves: moves.join(' '), ownerId, sessionBoard, clientId })
        .run();
      for (const userId of participants) tx.insert(gameParticipants).values({ gameId: id, userId, endedAt: input.endedAt }).run();
      return { id, ...rest, moves };
    });
  }

  get(id: string): GameRecord | null {
    const row = this.db.select().from(games).where(eq(games.id, id)).get();
    return row ? toRecord(row) : null;
  }

  /** Stores a Daily quest win's stars once its moves are checked. */
  setQuestStars(id: string, stars: QuestStars): void {
    const meta = this.db.select({ meta: games.meta }).from(games).where(eq(games.id, id)).get()?.meta;
    if (meta?.quest) {
      this.db
        .update(games)
        .set({ meta: { ...meta, quest: { ...meta.quest, stars } } })
        .where(eq(games.id, id))
        .run();
    }
  }

  /**
   * People the user played most recently (newest first, each once), from their last `limit` games: one indexed
   * lookup, for pinning familiar faces in a crowded room.
   */
  recentOpponents(userId: string, limit = 40): string[] {
    const rows = this.db
      .select({ white: games.white, black: games.black })
      .from(gameParticipants)
      .innerJoin(games, eq(games.id, gameParticipants.gameId))
      .where(eq(gameParticipants.userId, userId))
      .orderBy(desc(gameParticipants.endedAt))
      .limit(limit)
      .all();
    const seen = new Set<string>();
    for (const row of rows) {
      for (const p of [row.white, row.black]) {
        const ids = p.kind === 'user' ? [p.user.id] : p.kind === 'team' ? p.members.map((m) => m.id) : [];
        for (const id of ids) if (id !== userId) seen.add(id);
      }
    }
    return [...seen];
  }

  /**
   * Games a user played or saved, newest first. Public: profiles show them, like on lichess.
   * `cursor` is the opaque `nextCursor` of the previous page (endedAt + id, so ties never skip rows).
   * `origin` keeps only games from one source (friends, computer, daily, imports).
   */
  listForUser(userId: string, limit: number, cursor?: string, origin?: GameOrigin): { games: GameSummary[]; nextCursor: string | null } {
    const [endedAtText, lastId] = cursor?.split(':') ?? [];
    const endedAt = Number(endedAtText);
    const after =
      cursor && lastId && Number.isFinite(endedAt)
        ? or(lt(gameParticipants.endedAt, endedAt), and(eq(gameParticipants.endedAt, endedAt), lt(gameParticipants.gameId, lastId)))
        : undefined;
    const rows = this.db
      .select({ game: listColumns })
      .from(gameParticipants)
      .innerJoin(games, eq(games.id, gameParticipants.gameId))
      .where(and(eq(gameParticipants.userId, userId), after, origin ? eq(games.origin, origin) : undefined))
      .orderBy(desc(gameParticipants.endedAt), desc(gameParticipants.gameId))
      .limit(limit)
      .all();
    const list = rows.map((r) => toSummary(r.game));
    const last = list[list.length - 1];
    return { games: list, nextCursor: list.length === limit && last ? `${last.endedAt}:${last.id}` : null };
  }

  /** Finished games a player saved against the in-browser computer, and how many they won. */
  computerRecord(userId: string): { games: number; wins: number } {
    const won = sql<number>`coalesce(sum(case when (json_extract(${games.white}, '$.user.id') = ${userId} and ${games.result} = '1-0') or (json_extract(${games.black}, '$.user.id') = ${userId} and ${games.result} = '0-1') then 1 else 0 end), 0)`;
    const [row] = this.db
      .select({ games: sql<number>`count(*)`, wins: won })
      .from(games)
      .where(and(eq(games.ownerId, userId), eq(games.origin, 'computer'), sql`${games.result} is not null`))
      .all();
    return { games: row?.games ?? 0, wins: row?.wins ?? 0 };
  }

  /** Stores a game played outside the server (in-browser computer, PGN import). */
  saveFromPgn(me: PublicUser, input: SaveGameInput): GameRecord {
    const player = (p: SaveGameInput['white']): PlayerInfo => (p.kind === 'me' ? { kind: 'user', user: me } : p);
    const white = player(input.white);
    const black = player(input.black);
    if (input.origin === 'computer' && white.kind !== 'user' && black.kind !== 'user') {
      throw new UserError('BAD_REQUEST', /*i18n*/ 'A computer game needs you on one side');
    }
    let parsed: ParsedPgn;
    try {
      parsed = parsePgn(input.pgn);
    } catch (err) {
      throw new UserError('BAD_REQUEST', /*i18n*/ "That PGN didn't load: {reason}", {
        reason: err instanceof Error ? err.message : String(err),
      });
    }
    if (input.moveTimes && input.moveTimes.length !== parsed.moves.length) {
      throw new UserError('BAD_REQUEST', /*i18n*/ 'Move times must match the number of moves');
    }
    // The final position decides mate/stalemate; the PGN's Result tag covers resignations and time.
    const outcome = positionOutcome(replayMoves(parsed.initialFen, parsed.moves).chess);
    const result = outcome?.result ?? parsed.result;
    const now = Date.now();
    return this.record({
      mode: 'standard',
      origin: input.origin,
      white,
      black,
      timeControl: null,
      initialFen: parsed.initialFen,
      moves: parsed.moves,
      moveTimes: input.moveTimes ?? null,
      result,
      termination: input.termination ?? outcome?.termination ?? (result ? 'unknown' : 'aborted'),
      source: input.source ?? null,
      sessionId: null,
      guildId: null,
      createdAt: now,
      endedAt: now,
      ownerId: me.id,
      clientId: input.clientId ?? null,
      // The help is the player's: a computer game has them on exactly one side.
      ...(input.origin === 'computer' &&
        input.assists && { meta: { assists: { [input.white.kind === 'me' ? 'white' : 'black']: input.assists } } }),
    });
  }
}
