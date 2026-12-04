import { aiLevel, moveToUci, type Outcome, otherSide, positionOutcome, replayMoves, uciToMove } from '@rok/rules';
import {
  DAILY_MAX_MOVES,
  DAILY_RESIGN_EVAL,
  DAILY_RESIGN_TURNS,
  type DailyAttemptView,
  type DailyEnding,
  type DailyMoveResult,
  type DailyPostRecapInput,
  type DailyRules,
  type DailyStatus,
  type DailyToday,
  type GameResult,
  type PlayerInfo,
  type PublicUser,
  questStars,
  roomIdOf,
  type Termination,
} from '@rok/shared';
import { TRPCError } from '@trpc/server';
import type { Chess } from 'chess.js';
import { and, desc, eq } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { type ChessEngine, EngineBusyError } from '../../engine/engine';
import { type DiscordApi, DiscordApiError } from '../../platform/discord';
import type { RoomService } from '../../platform/rooms';
import { systemTime, type TimeSource } from '../../sessions/time';
import type { GamesService } from '../games/service';
import { playButton } from '../interactions/launches';
import type { UsersService } from '../users/service';
import { DailyBoards } from './boards';
import { DailyChannelCards, messageForm } from './cards';
import { materialEdgeText } from './material';
import { DailyQualityTagger, decodeQuality } from './quality';
import { recapKey, recapPng, signRecap, verifyRecap } from './recap';
import { type DailyChallenge, type DailyPosition, DailySchedule, dayNumberAt, dayStartMs, loadDailySeed, utcDate } from './schedule';
import { dailyAttempts } from './schema';
import { botHealthOf, isLostFor, scoreCp, shareText, streakOf } from './scoring';

/** Depth of the computer's honest look at its own position for the resignation rule, whatever its level. */
const RESIGN_CHECK_DEPTH = 10;
/** One recap post per user per this long. */
export const RECAP_COOLDOWN_MS = 10_000;
const BOT_MISSING = "The Rok bot can't post in this server. Ask a server admin to add the bot and let it send messages in this channel.";

export const DAILY_RULES: DailyRules = {
  maxMoves: DAILY_MAX_MOVES,
  resignEval: DAILY_RESIGN_EVAL,
  resignTurns: DAILY_RESIGN_TURNS,
  lines: [
    "You're ahead. Win it from here!",
    'Checkmate the computer, or get so far ahead that it gives up.',
    `You have ${DAILY_MAX_MOVES} moves. A draw counts as a loss.`,
    'One try a day. Win in 25 moves or fewer for three stars.',
  ],
};

type AttemptRow = typeof dailyAttempts.$inferSelect;

export interface DailyServiceDeps {
  db: Db;
  games: GamesService;
  users: UsersService;
  rooms: RoomService;
  engine: ChessEngine;
  /** For posting recaps into Discord channels. */
  discord: DiscordApi;
  /** Server secret; recap image URLs are signed with a key derived from it. */
  secret: string;
  /** Where the website lives (links in recap posts). */
  publicUrl: string;
  /** The server answers Discord interactions, so bot messages get a Play now! button instead of a website link. */
  interactions?: boolean;
  /** Clock (ms); injectable for tests. Defaults to `time.now`. */
  now?: () => number;
  /** Timers for the channel cards (default: real time). */
  time?: TimeSource;
  /** Positions to draw from (default: the bundled seed, loaded on first use). */
  positions?: readonly DailyPosition[];
  /** Rows on a leaderboard (default 50); the viewer's own rank is always included. */
  leaderboardSize?: number;
  /** Wait before a busy engine is asked again for move quality (default 5 s). */
  qualityRetryMs?: number;
}

interface Ended {
  status: Exclude<DailyStatus, 'playing'>;
  ending: DailyEnding;
  termination: Termination;
}

/** The computer's side of a turn: its reply (if it moved), its view of the position and, if the game ended, how. */
interface TurnOutcome {
  reply: { uci: string; ms: number } | null;
  losingTurns: number;
  /** The computer's resign-check score in centipawns (its side); null when it didn't look. */
  botCp: number | null;
  ended: Ended | null;
}

/** Everything that changes on an attempt in one request. */
interface AttemptChange {
  added: { uci: string; ms: number }[];
  losingTurns: number;
  botCp: number | null;
  ended: Ended | null;
  playerMoves: number;
  timeMs: number;
}

const drawEnding = (o: Outcome): Ended => ({ status: 'failed', ending: 'draw', termination: o.termination });

/**
 * The daily quest: each UTC day everyone gets the same winning position and plays it out against
 * the server's engine. One attempt per user per day; it counts for the day it started. Finished
 * attempts get their move quality worked out in the background (`quality`); the boards, streaks
 * and history live in `boards`.
 */
export class DailyService {
  readonly boards: DailyBoards;
  readonly quality: DailyQualityTagger;
  /** The "who's playing" cards and next-day summaries in Discord channels. */
  readonly cards: DailyChannelCards;
  private readonly db: Db;
  private readonly games: GamesService;
  private readonly rooms: RoomService;
  private readonly engine: ChessEngine;
  private readonly discord: DiscordApi;
  private readonly recapKey: Buffer;
  private readonly publicUrl: string;
  private readonly interactions: boolean;
  private readonly now: () => number;
  private readonly positions: readonly DailyPosition[] | undefined;
  private scheduleCache: DailySchedule | null = null;
  /** Per-user tail of the move/start/resign chain, so one user's requests run one at a time. */
  private readonly locks = new Map<string, Promise<unknown>>();
  private readonly lastRecapAt = new Map<string, number>();

  constructor(deps: DailyServiceDeps) {
    this.db = deps.db;
    this.games = deps.games;
    this.rooms = deps.rooms;
    this.engine = deps.engine;
    this.discord = deps.discord;
    this.recapKey = recapKey(deps.secret);
    this.publicUrl = deps.publicUrl.replace(/\/+$/, '');
    this.interactions = deps.interactions ?? false;
    const time = deps.time ?? systemTime;
    this.now = deps.now ?? time.now;
    this.positions = deps.positions;
    this.boards = new DailyBoards({ db: deps.db, users: deps.users, rooms: deps.rooms, now: this.now, size: deps.leaderboardSize ?? 50 });
    this.quality = new DailyQualityTagger({ db: deps.db, engine: deps.engine, retryMs: deps.qualityRetryMs });
    this.cards = new DailyChannelCards({
      db: deps.db,
      boards: this.boards,
      rooms: deps.rooms,
      discord: deps.discord,
      time: { ...time, now: this.now },
      interactions: this.interactions,
      publicUrl: this.publicUrl,
    });
    // Restart recovery: attempts that finished before the check ran get it now.
    this.quality.resume();
  }

  private get schedule(): DailySchedule {
    this.scheduleCache ??= new DailySchedule(this.positions ?? loadDailySeed());
    return this.scheduleCache;
  }

  challengeOf(day: number): DailyChallenge {
    return this.schedule.forDay(day);
  }

  today(user: PublicUser | null): DailyToday {
    const now = this.now();
    const day = dayNumberAt(now);
    const challenge = this.challengeOf(day);
    const level = aiLevel(challenge.level);
    const mine = user ? this.attemptsOf(user.id) : [];
    if (user) this.boards.noteGuilds(user.id, now);
    const todays = mine.find((a) => a.day === day);
    const unfinished = mine.find((a) => a.day < day && a.status === 'playing');
    const streak = user ? streakOf(mine, day) : 0;
    return {
      number: day,
      date: challenge.date,
      fen: challenge.position.fen,
      color: challenge.position.color,
      level: level.level,
      levelName: level.name,
      levelStrength: level.strength,
      materialEdge: materialEdgeText(challenge.position.fen, challenge.position.color),
      rules: DAILY_RULES,
      myAttempt: todays ? this.view(todays, streak) : null,
      unfinished: unfinished ? this.view(unfinished, streak) : null,
      streak,
      nextInMs: dayStartMs(day + 1) - now,
      questsPlayed: mine.length,
      // The seed's eval is from the player's side.
      botHealth: botHealthOf(-challenge.position.eval),
    };
  }

  start(user: PublicUser): Promise<DailyAttemptView> {
    return this.serialized(user.id, () => {
      const now = this.now();
      const day = dayNumberAt(now);
      this.boards.noteGuilds(user.id, now);
      const playing = this.playingAttempt(user.id);
      if (playing && playing.day === day) return this.viewWithStreak(playing);
      if (playing) throw new TRPCError({ code: 'CONFLICT', message: `Finish quest #${playing.day} first` });
      if (this.attempt(user.id, day)) throw new TRPCError({ code: 'CONFLICT', message: 'You already played today. Come back tomorrow!' });
      const challenge = this.challengeOf(day);
      const row: AttemptRow = {
        userId: user.id,
        day,
        positionId: challenge.position.id,
        initialFen: challenge.position.fen,
        color: challenge.position.color,
        level: challenge.level,
        moves: '',
        moveTimes: [],
        status: 'playing',
        ending: null,
        termination: null,
        playerMoves: 0,
        timeMs: 0,
        turnStartedAt: now,
        losingTurns: 0,
        gameId: null,
        startedAt: now,
        endedAt: null,
        quality: null,
        botCp: null,
      };
      this.db.insert(dailyAttempts).values(row).run();
      this.cards.touch(user.id, day);
      return this.viewWithStreak(row);
    });
  }

  /** Plays a move in attempt #`number` (the one the client is showing), `ply` moves into it. */
  move(user: PublicUser, number: number, uci: string, ply: number): Promise<DailyMoveResult> {
    return this.serialized(user.id, async () => {
      const attempt = this.requirePlaying(user.id, number);
      const moves = splitMoves(attempt.moves);
      if (ply !== moves.length) throw new TRPCError({ code: 'CONFLICT', message: 'The board changed. Refresh and try again.' });
      const { chess } = replayMoves(attempt.initialFen, moves);
      let played: string;
      try {
        played = moveToUci(chess.move(uciToMove(uci)));
      } catch {
        throw new TRPCError({ code: 'BAD_REQUEST', message: "That move isn't allowed" });
      }
      const thinkMs = Math.max(0, this.now() - attempt.turnStartedAt);
      const playerMoves = attempt.playerMoves + 1;
      const turn = await this.computerTurn(attempt, chess, [...moves, played], playerMoves);
      const added = [{ uci: played, ms: thinkMs }, ...(turn.reply ? [turn.reply] : [])];
      const row = this.save(user, attempt, { ...turn, added, playerMoves, timeMs: attempt.timeMs + thinkMs });
      const streak = this.streak(user.id);
      return { ...this.view(row, streak), reply: turn.reply?.uci ?? null, streak };
    });
  }

  resign(user: PublicUser, number: number): Promise<DailyAttemptView> {
    return this.serialized(user.id, () => {
      const attempt = this.requirePlaying(user.id, number);
      const change: AttemptChange = {
        added: [],
        losingTurns: attempt.losingTurns,
        botCp: null,
        ended: { status: 'failed', ending: 'resigned', termination: 'resign' },
        playerMoves: attempt.playerMoves,
        timeMs: attempt.timeMs,
      };
      return this.viewWithStreak(this.save(user, attempt, change));
    });
  }

  /**
   * A signed URL of the recap image of day `number` for the viewer's server ('guild') or everyone.
   * Only for viewers who may see that day's results, so a link never reveals more than its signer saw.
   */
  recapUrl(viewer: PublicUser, number: number, scope: 'guild' | 'global'): { url: string } {
    const guildId = this.boards.scopeGuild(viewer, scope);
    this.requireRevealed(viewer, number);
    const g = guildId ?? 'global';
    const query = new URLSearchParams({ g, sig: signRecap(this.recapKey, number, g) });
    return { url: `/api/daily/${number}/recap.png?${query}` };
  }

  /** The recap PNG for a signed URL; null when the signature doesn't match. */
  async recapImage(number: number, g: string, sig: string): Promise<Buffer | null> {
    if (!verifyRecap(this.recapKey, number, g, sig)) return null;
    return recapPng(this.boards.recapData(number, g === 'global' ? null : g));
  }

  /** The bot posts the recap of day `number` into the Discord channel of a room the viewer is in. */
  async postRecap(viewer: PublicUser, { number, room: ref }: DailyPostRecapInput): Promise<void> {
    const roomId = roomIdOf(ref);
    const room = this.rooms.roomsOfUser(viewer.id).find((r) => r.id === roomId);
    if (ref.kind !== 'discord' || !room?.channelId) {
      throw new TRPCError({ code: 'FORBIDDEN', message: 'Open Rok in a Discord channel to post the recap there.' });
    }
    if (!room.guildId) throw new TRPCError({ code: 'BAD_REQUEST', message: 'The bot can only post in server channels.' });
    this.requireRevealed(viewer, number);
    this.takeRecapSlot(viewer.id);

    const png = await recapPng(this.boards.recapData(number, room.guildId));
    // Discord rejects link buttons that are not https.
    const link = this.publicUrl.startsWith('https://') ? `${this.publicUrl}/daily` : null;
    const button = playButton({ interactions: this.interactions, publicUrl: this.publicUrl, path: '/daily', linkLabel: 'Play the quest' });
    const payload = {
      allowed_mentions: { parse: [] },
      embeds: [
        {
          title: `Daily quest #${number}`,
          ...(link ? { url: link } : {}),
          color: 0xb8ff3c,
          image: { url: 'attachment://recap.png' },
          footer: { text: `Posted by ${viewer.name}` },
        },
      ],
      components: button ? [{ type: 1, components: [button] }] : [],
    };
    const form = messageForm(payload, png);
    let sent: unknown;
    try {
      sent = await this.discord.request(`/channels/${room.channelId}/messages`, { method: 'POST', body: form });
    } catch (err) {
      if (err instanceof DiscordApiError && (err.status === 403 || err.status === 404)) {
        throw new TRPCError({ code: 'PRECONDITION_FAILED', message: BOT_MISSING, cause: err });
      }
      throw new TRPCError({ code: 'BAD_GATEWAY', message: "Discord didn't accept the post. Try again in a moment.", cause: err });
    }
    // null means Discord answered 404: the bot can't see this channel.
    if (sent === null) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: BOT_MISSING });
  }

  private requireRevealed(viewer: PublicUser, number: number): void {
    if (number > dayNumberAt(this.now()) || !this.boards.revealedTo(viewer.id, number)) {
      throw new TRPCError({ code: 'FORBIDDEN', message: 'Finish the quest first to see how everyone did.' });
    }
  }

  private takeRecapSlot(userId: string): void {
    const now = this.now();
    for (const [id, at] of this.lastRecapAt) if (now - at >= RECAP_COOLDOWN_MS) this.lastRecapAt.delete(id);
    if (this.lastRecapAt.has(userId)) {
      throw new TRPCError({ code: 'TOO_MANY_REQUESTS', message: 'You just posted a recap. Try again in a few seconds.' });
    }
    this.lastRecapAt.set(userId, now);
  }

  /**
   * The computer's turn after the player's move, unless that move ended the game. `chess` is the
   * position after the player's move and advances with the reply.
   */
  private async computerTurn(attempt: AttemptRow, chess: Chess, moves: string[], playerMoves: number): Promise<TurnOutcome> {
    const outcome = positionOutcome(chess);
    const { losingTurns: before } = attempt;
    if (outcome?.termination === 'checkmate')
      return { reply: null, losingTurns: before, botCp: null, ended: { status: 'won', ending: 'checkmate', termination: 'checkmate' } };
    if (outcome) return { reply: null, losingTurns: before, botCp: null, ended: drawEnding(outcome) };

    const started = this.now();
    const judged = await this.think(() =>
      this.engine.search(
        { fen: attempt.initialFen, moves, depth: RESIGN_CHECK_DEPTH, multipv: 1, skill: 20 },
        { owner: `daily:${attempt.userId}` },
      ),
    );
    const score = judged.lines[0]?.score;
    const botCp = score ? scoreCp(score) : null;
    const losingTurns = isLostFor(score) ? before + 1 : 0;
    if (losingTurns >= DAILY_RESIGN_TURNS)
      return { reply: null, losingTurns, botCp, ended: { status: 'won', ending: 'computer-resigned', termination: 'resign' } };
    if (playerMoves >= DAILY_MAX_MOVES)
      return { reply: null, losingTurns, botCp, ended: { status: 'failed', ending: 'move-limit', termination: 'move-limit' } };

    const uci = await this.think(() =>
      this.engine.chooseMove(attempt.initialFen, attempt.level, { moves, owner: `daily:${attempt.userId}` }),
    );
    if (!uci) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: "The computer couldn't find a move. Try again." });
    chess.move(uciToMove(uci));
    const reply = { uci, ms: this.now() - started };
    const after = positionOutcome(chess);
    if (after?.termination === 'checkmate')
      return { reply, losingTurns, botCp, ended: { status: 'failed', ending: 'checkmated', termination: 'checkmate' } };
    return { reply, losingTurns, botCp, ended: after ? drawEnding(after) : null };
  }

  /** Runs an engine call; a failure leaves the attempt untouched so the player can resend the move. */
  private async think<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (err) {
      if (err instanceof EngineBusyError) throw new TRPCError({ code: 'TOO_MANY_REQUESTS', message: err.message, cause: err });
      throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'The computer got stuck. Try that move again.', cause: err });
    }
  }

  /** Writes the change; a finished attempt is also stored as a game and queued for its move quality. */
  private save(user: PublicUser, attempt: AttemptRow, change: AttemptChange): AttemptRow {
    const now = this.now();
    const row: AttemptRow = {
      ...attempt,
      moves: [...splitMoves(attempt.moves), ...change.added.map((m) => m.uci)].join(' '),
      moveTimes: [...attempt.moveTimes, ...change.added.map((m) => m.ms)],
      playerMoves: change.playerMoves,
      timeMs: change.timeMs,
      turnStartedAt: now,
      losingTurns: change.losingTurns,
      botCp: change.botCp ?? attempt.botCp,
    };
    const { ended } = change;
    if (ended) Object.assign(row, { status: ended.status, ending: ended.ending, termination: ended.termination, endedAt: now });
    const update = () => {
      if (ended) row.gameId = this.recordGame(user, row, ended).id;
      const { userId, day, ...changes } = row;
      this.db
        .update(dailyAttempts)
        .set(changes)
        .where(and(eq(dailyAttempts.userId, userId), eq(dailyAttempts.day, day)))
        .run();
    };
    this.db.transaction(update);
    if (ended) this.quality.add({ userId: row.userId, day: row.day });
    this.cards.touch(row.userId, row.day);
    return row;
  }

  private recordGame(user: PublicUser, row: AttemptRow, ended: Ended): { id: string } {
    const me: PlayerInfo = { kind: 'user', user };
    const computer: PlayerInfo = { kind: 'ai', level: row.level };
    const winner = ended.status === 'won' ? row.color : otherSide(row.color);
    let result: GameResult | null = winner === 'white' ? '1-0' : '0-1';
    if (ended.ending === 'draw') result = '1/2-1/2';
    if (ended.ending === 'move-limit') result = null;
    return this.games.record({
      mode: 'standard',
      origin: 'daily',
      white: row.color === 'white' ? me : computer,
      black: row.color === 'white' ? computer : me,
      timeControl: null,
      initialFen: row.initialFen,
      moves: splitMoves(row.moves),
      moveTimes: row.moveTimes,
      result,
      termination: ended.termination,
      source: null,
      sessionId: null,
      guildId: null,
      createdAt: row.startedAt,
      endedAt: row.endedAt ?? this.now(),
      ownerId: user.id,
    });
  }

  /** The attempt the client is acting on; it must still be in progress (an old tab gets CONFLICT). */
  private requirePlaying(userId: string, number: number): AttemptRow {
    const attempt = this.attempt(userId, number);
    if (!attempt) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: `Start quest #${number} first` });
    if (attempt.status !== 'playing') throw new TRPCError({ code: 'CONFLICT', message: `Quest #${number} is already over` });
    return attempt;
  }

  private attempt(userId: string, day: number): AttemptRow | undefined {
    return this.db
      .select()
      .from(dailyAttempts)
      .where(and(eq(dailyAttempts.userId, userId), eq(dailyAttempts.day, day)))
      .get();
  }

  private playingAttempt(userId: string): AttemptRow | undefined {
    return this.db
      .select()
      .from(dailyAttempts)
      .where(and(eq(dailyAttempts.userId, userId), eq(dailyAttempts.status, 'playing')))
      .orderBy(desc(dailyAttempts.day))
      .get();
  }

  private attemptsOf(userId: string): AttemptRow[] {
    return this.db.select().from(dailyAttempts).where(eq(dailyAttempts.userId, userId)).orderBy(desc(dailyAttempts.day)).all();
  }

  private streak(userId: string): number {
    const days = this.db
      .select({ day: dailyAttempts.day, status: dailyAttempts.status })
      .from(dailyAttempts)
      .where(eq(dailyAttempts.userId, userId))
      .all();
    return streakOf(days, dayNumberAt(this.now()));
  }

  private viewWithStreak(row: AttemptRow): DailyAttemptView {
    return this.view(row, this.streak(row.userId));
  }

  private view(row: AttemptRow, streak: number): DailyAttemptView {
    const moves = splitMoves(row.moves);
    const ended = row.status !== 'playing' && row.ending;
    return {
      number: row.day,
      date: utcDate(dayStartMs(row.day)),
      status: row.status,
      ending: row.ending,
      termination: row.termination,
      initialFen: row.initialFen,
      fen: replayMoves(row.initialFen, moves).chess.fen(),
      color: row.color,
      level: row.level,
      moves,
      playerMoves: row.playerMoves,
      timeMs: row.timeMs,
      computerLosingTurns: row.losingTurns,
      startedAt: row.startedAt,
      endedAt: row.endedAt,
      gameId: row.gameId,
      shareText: ended
        ? shareText({ number: row.day, status: row.status, ending: ended, playerMoves: row.playerMoves, timeMs: row.timeMs }, streak)
        : null,
      stars: questStars(row.status, row.playerMoves),
      quality: decodeQuality(row.quality),
      // A won game leaves the bot with nothing; before its first look, the seed's eval (player's side) stands in.
      botHealth: row.status === 'won' ? 0 : botHealthOf(row.botCp ?? -this.challengeOf(row.day).position.eval),
    };
  }

  private serialized<T>(userId: string, task: () => T | Promise<T>): Promise<T> {
    const previous = this.locks.get(userId) ?? Promise.resolve();
    const run = previous.then(task);
    const tail = run.catch(() => undefined);
    this.locks.set(userId, tail);
    void tail.then(() => {
      if (this.locks.get(userId) === tail) this.locks.delete(userId);
    });
    return run;
  }
}

function splitMoves(moves: string): string[] {
  return moves ? moves.split(' ') : [];
}
