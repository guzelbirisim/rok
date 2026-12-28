import { aiLevel, moveToUci, type Outcome, otherSide, positionOutcome, replayMoves, uciToMove } from '@rok/rules';
import {
  DAILY_MAX_MOVES,
  DAILY_RESIGN_EVAL,
  DAILY_RESIGN_TURNS,
  type DailyAttemptView,
  type DailyEnding,
  type DailyMoveResult,
  type DailyRecapMomentInput,
  type DailyRules,
  type DailySafetyCatch,
  type DailyStatus,
  type DailyToday,
  DEFAULT_LOCALE,
  type GameResult,
  type Locale,
  type PlayerInfo,
  type PublicUser,
  type QuestStars,
  questStars,
  type Termination,
} from '@rok/shared';
import type { Chess } from 'chess.js';
import { and, asc, desc, eq } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { type ChessEngine, EngineBusyError } from '../../engine/engine';
import { UserError } from '../../i18n';
import { type DiscordApi, shareMomentUrl } from '../../platform/discord';
import type { EventBus } from '../../platform/events';
import type { RoomService } from '../../platform/rooms';
import { systemTime, type TimeSource } from '../../sessions/time';
import type { GamesService } from '../games/service';
import type { CommunityPlays } from '../interactions/plays';
import type { UsersService } from '../users/service';
import { DailyBoards } from './boards';
import { DailyCards } from './cards';
import { DailyQualityTagger, decodeQuality } from './quality';
import { recapKey, recapPng, signRecap, verifyRecap } from './recap';
import { type DailyChallenge, type DailyPosition, DailySchedule, dayNumberAt, dayStartMs, loadDailySeed, utcDate } from './schedule';
import { dailyAttempts } from './schema';
import { bestStreakOf, botHealthOf, isLostFor, safetyCatch, scoreCp, streakOf } from './scoring';

declare module '../../platform/events' {
  interface AppEvents {
    /** A Daily quest attempt ended (won or failed). */
    'daily.ended': { userId: string; day: number; status: DailyStatus };
  }
}

/** Depth of the computer's honest look at its own position for the resignation rule, whatever its level. */
const RESIGN_CHECK_DEPTH = 10;
/** One recap share per user per this long. */
export const RECAP_COOLDOWN_MS = 10_000;
/** A recap picture is drawn at most once per this long (the route's browser cache is as long). */
export const RECAP_RENDER_MS = 60_000;
/** Recap pictures kept at once: a day has one per community and language that asks. */
const RECAP_RENDERS_KEPT = 64;

export const DAILY_RULES: DailyRules = {
  maxMoves: DAILY_MAX_MOVES,
  resignEval: DAILY_RESIGN_EVAL,
  resignTurns: DAILY_RESIGN_TURNS,
  lines: [
    "You're ahead. Win it from here!",
    'Checkmate the computer, or get so far ahead that it gives up.',
    `You have ${DAILY_MAX_MOVES} moves. A draw counts as a loss.`,
    'One try a day. Win in 25 moves or fewer for three stars.',
    'One safety net: if a move throws the win away, you get to pick another, for 2 stars at most.',
  ],
};

type AttemptRow = typeof dailyAttempts.$inferSelect;

/** A player's Daily quest today, as Discord's /status and /share tell it. */
export interface DailyQuestStatus {
  number: number;
  /** Their attempt today; null when they haven't started it (or never signed in to Rok). */
  attempt: { status: DailyStatus; stars: QuestStars; playerMoves: number } | null;
  streak: number;
  /** Today's players in the chat it was asked from (a server, else a DM or group DM), and how many cleared it. */
  community: { played: number; cleared: number };
}

export interface DailyServiceDeps {
  db: Db;
  games: GamesService;
  users: UsersService;
  rooms: RoomService;
  engine: ChessEngine;
  /** Uploads recap pictures for Discord's share dialog and sends the Daily quest's launch follow-ups. */
  discord: DiscordApi;
  /** What communities play, and when it changes: the launch cards tell it (`DailyCards`). */
  events: EventBus;
  plays: CommunityPlays;
  /** Server secret; recap image URLs are signed with a key derived from it. */
  secret: string;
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

/** The safety net stopped the player's move: nothing was played. */
interface Caught {
  caught: DailySafetyCatch;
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
  /** The "who's playing" cards and next-day summaries, sent as follow-ups of Discord launches. */
  readonly cards: DailyCards;
  private readonly db: Db;
  private readonly games: GamesService;
  private readonly rooms: RoomService;
  private readonly engine: ChessEngine;
  private readonly discord: DiscordApi;
  private readonly events: EventBus;
  private readonly recapKey: Buffer;
  private readonly now: () => number;
  private readonly positions: readonly DailyPosition[] | undefined;
  private scheduleCache: DailySchedule | null = null;
  /** Per-user tail of the move/start/resign chain, so one user's requests run one at a time. */
  private readonly locks = new Map<string, Promise<unknown>>();
  private readonly lastRecapAt = new Map<string, number>();
  /** Recent recap pictures by day, scope and language; a signed URL can be hit as often as anyone likes. */
  private readonly recapRenders = new Map<string, { at: number; png: Promise<Buffer> }>();

  constructor(deps: DailyServiceDeps) {
    this.db = deps.db;
    this.games = deps.games;
    this.rooms = deps.rooms;
    this.engine = deps.engine;
    this.discord = deps.discord;
    this.events = deps.events;
    this.recapKey = recapKey(deps.secret);
    const time = deps.time ?? systemTime;
    this.now = deps.now ?? time.now;
    this.positions = deps.positions;
    this.boards = new DailyBoards({ db: deps.db, users: deps.users, rooms: deps.rooms, now: this.now, size: deps.leaderboardSize ?? 50 });
    this.quality = new DailyQualityTagger({
      db: deps.db,
      engine: deps.engine,
      retryMs: deps.qualityRetryMs,
      onTagged: () => this.boards.changed(),
    });
    this.cards = new DailyCards({
      db: deps.db,
      boards: this.boards,
      rooms: deps.rooms,
      discord: deps.discord,
      events: deps.events,
      plays: deps.plays,
      games: deps.games,
      time: { ...time, now: this.now },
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

  /**
   * The computer level everyone faces on `day`: the one its first attempt got, so a retune of the
   * weekly ramp mid-day never splits a day; the schedule's before anyone started.
   */
  private dayLevel(day: number): number {
    const first = this.db
      .select({ level: dailyAttempts.level })
      .from(dailyAttempts)
      .where(eq(dailyAttempts.day, day))
      .orderBy(asc(dailyAttempts.startedAt))
      .limit(1)
      .get();
    return first?.level ?? this.challengeOf(day).level;
  }

  today(user: PublicUser | null): DailyToday {
    const now = this.now();
    const day = dayNumberAt(now);
    const challenge = this.challengeOf(day);
    const level = aiLevel(this.dayLevel(day));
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
      rules: DAILY_RULES,
      myAttempt: todays ? this.view(todays) : null,
      unfinished: unfinished ? this.view(unfinished) : null,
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
      if (playing && playing.day === day) return this.view(playing);
      if (playing) throw new UserError('CONFLICT', /*i18n*/ 'Finish quest #{number} first', { number: playing.day });
      if (this.attempt(user.id, day)) throw new UserError('CONFLICT', /*i18n*/ 'You already played today. Come back tomorrow!');
      const challenge = this.challengeOf(day);
      const row: AttemptRow = {
        userId: user.id,
        day,
        positionId: challenge.position.id,
        initialFen: challenge.position.fen,
        color: challenge.position.color,
        level: this.dayLevel(day),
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
        safetyNetUsed: false,
      };
      this.db.insert(dailyAttempts).values(row).run();
      this.boards.changed();
      this.cards.touch(user.id, day);
      return this.view(row);
    });
  }

  /** Plays a move in attempt #`number` (the one the client is showing), `ply` moves into it. */
  move(user: PublicUser, number: number, uci: string, ply: number): Promise<DailyMoveResult> {
    return this.serialized(user.id, async () => {
      const attempt = this.requirePlaying(user.id, number);
      const moves = splitMoves(attempt.moves);
      if (ply !== moves.length) throw new UserError('CONFLICT', /*i18n*/ 'The board changed. Refresh and try again.');
      const { chess } = replayMoves(attempt.initialFen, moves);
      let played: string;
      try {
        played = moveToUci(chess.move(uciToMove(uci)));
      } catch {
        throw new UserError('BAD_REQUEST', /*i18n*/ "That move isn't allowed");
      }
      const thinkMs = Math.max(0, this.now() - attempt.turnStartedAt);
      const playerMoves = attempt.playerMoves + 1;
      const turn = await this.computerTurn(attempt, chess, [...moves, played], playerMoves);
      if ('caught' in turn) {
        // Nothing is played: the board stays, the clock keeps running, and the net is spent.
        const row = { ...attempt, safetyNetUsed: true };
        this.db
          .update(dailyAttempts)
          .set({ safetyNetUsed: true })
          .where(and(eq(dailyAttempts.userId, row.userId), eq(dailyAttempts.day, row.day)))
          .run();
        this.boards.changed();
        return { ...this.view(row), reply: null, caught: turn.caught, streak: this.streak(user.id) };
      }
      const added = [{ uci: played, ms: thinkMs }, ...(turn.reply ? [turn.reply] : [])];
      const row = this.save(user, attempt, { ...turn, added, playerMoves, timeMs: attempt.timeMs + thinkMs });
      const streak = this.streak(user.id);
      return { ...this.view(row), reply: turn.reply?.uci ?? null, caught: null, streak };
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
      return this.view(this.save(user, attempt, change));
    });
  }

  /**
   * A signed URL of the recap image of day `number` for the viewer's server ('guild') or everyone.
   * Only for viewers who may see that day's results, so a link never reveals more than its signer saw.
   */
  recapUrl(viewer: PublicUser, number: number, scope: 'guild' | 'global', locale: Locale = DEFAULT_LOCALE): { url: string } {
    const guildId = this.rooms.scopeGuild(viewer.id, scope);
    this.requireRevealed(viewer, number);
    const g = guildId ?? 'global';
    // The language isn't signed: it only changes the words, never what the picture reveals.
    const query = new URLSearchParams({ lang: locale, g, sig: signRecap(this.recapKey, number, g) });
    return { url: `/api/daily/${number}/recap.png?${query}` };
  }

  /** The recap PNG for a signed URL; null when the signature doesn't match. Drawn at most once a minute. */
  async recapImage(number: number, g: string, sig: string, locale: Locale = DEFAULT_LOCALE): Promise<Buffer | null> {
    if (!verifyRecap(this.recapKey, number, g, sig)) return null;
    const key = `${number} ${g} ${locale}`;
    const now = this.now();
    const kept = this.recapRenders.get(key);
    if (kept && now - kept.at < RECAP_RENDER_MS) return kept.png;
    const png = recapPng(this.boards.recapData(number, g === 'global' ? null : g), locale);
    this.recapRenders.delete(key);
    this.recapRenders.set(key, { at: now, png });
    // A failed drawing isn't kept.
    png.catch(() => {
      if (this.recapRenders.get(key)?.png === png) this.recapRenders.delete(key);
    });
    for (const old of this.recapRenders.keys()) {
      if (this.recapRenders.size <= RECAP_RENDERS_KEPT) break;
      this.recapRenders.delete(old);
    }
    return png;
  }

  /**
   * The recap of day `number` (same scope as `recapUrl`) uploaded for Discord's share dialog, where
   * the player picks the chats to post it in. Returns its Discord CDN URL.
   */
  async recapMoment(
    viewer: PublicUser,
    { number, scope, accessToken }: DailyRecapMomentInput,
    locale: Locale = DEFAULT_LOCALE,
  ): Promise<{ mediaUrl: string }> {
    const guildId = this.rooms.scopeGuild(viewer.id, scope);
    this.requireRevealed(viewer, number);
    this.takeRecapSlot(viewer.id);
    const png = await recapPng(this.boards.recapData(number, guildId), locale);
    return { mediaUrl: await shareMomentUrl(this.discord, accessToken, png, `rok-quest-${number}.png`) };
  }

  private requireRevealed(viewer: PublicUser, number: number): void {
    if (number > dayNumberAt(this.now()) || !this.boards.revealedTo(viewer.id, number)) {
      throw new UserError('FORBIDDEN', /*i18n*/ 'Finish the quest first to see how everyone did.');
    }
  }

  private takeRecapSlot(userId: string): void {
    const now = this.now();
    for (const [id, at] of this.lastRecapAt) if (now - at >= RECAP_COOLDOWN_MS) this.lastRecapAt.delete(id);
    if (this.lastRecapAt.has(userId)) {
      throw new UserError('TOO_MANY_REQUESTS', /*i18n*/ 'You just shared a recap. Try again in a few seconds.');
    }
    this.lastRecapAt.set(userId, now);
  }

  /**
   * The computer's turn after the player's move, unless that move ended the game. `chess` is the
   * position after the player's move and advances with the reply. While the attempt's safety net is
   * unused, a move that draws or throws the win away (`safetyCatch`) is caught instead, before the reply.
   */
  private async computerTurn(attempt: AttemptRow, chess: Chess, moves: string[], playerMoves: number): Promise<TurnOutcome | Caught> {
    const outcome = positionOutcome(chess);
    const { losingTurns: before } = attempt;
    if (outcome?.termination === 'checkmate')
      return { reply: null, losingTurns: before, botCp: null, ended: { status: 'won', ending: 'checkmate', termination: 'checkmate' } };
    if (outcome && !attempt.safetyNetUsed) return { caught: 'draw' };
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
    if (score && !attempt.safetyNetUsed) {
      // Before the computer's first look, the seed's eval (player's side) stands in.
      const caught = safetyCatch(attempt.botCp ?? -this.challengeOf(attempt.day).position.eval, score);
      if (caught) return { caught };
    }
    const losingTurns = isLostFor(score) ? before + 1 : 0;
    if (losingTurns >= DAILY_RESIGN_TURNS)
      return { reply: null, losingTurns, botCp, ended: { status: 'won', ending: 'computer-resigned', termination: 'resign' } };
    if (playerMoves >= DAILY_MAX_MOVES)
      return { reply: null, losingTurns, botCp, ended: { status: 'failed', ending: 'move-limit', termination: 'move-limit' } };

    const uci = await this.think(() =>
      this.engine.chooseMove(attempt.initialFen, attempt.level, { moves, owner: `daily:${attempt.userId}` }),
    );
    if (!uci) throw new UserError('INTERNAL_SERVER_ERROR', /*i18n*/ "The computer couldn't find a move. Try again.");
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
      if (err instanceof EngineBusyError)
        throw new UserError('TOO_MANY_REQUESTS', /*i18n*/ 'The computer is busy right now. Try again in a moment.');
      throw new UserError('INTERNAL_SERVER_ERROR', /*i18n*/ 'The computer got stuck. Try that move again.', undefined, { cause: err });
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
    this.boards.changed();
    if (ended) {
      this.quality.add({ userId: row.userId, day: row.day });
      this.events.emit('daily.ended', { userId: row.userId, day: row.day, status: ended.status });
    }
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
      meta: { quest: { stars: questStars(row.status, row.playerMoves, row.safetyNetUsed), safetyNetUsed: row.safetyNetUsed } },
    });
  }

  /** The attempt the client is acting on; it must still be in progress (an old tab gets CONFLICT). */
  private requirePlaying(userId: string, number: number): AttemptRow {
    const attempt = this.attempt(userId, number);
    if (!attempt) throw new UserError('PRECONDITION_FAILED', /*i18n*/ 'Start quest #{number} first', { number });
    if (attempt.status !== 'playing') throw new UserError('CONFLICT', /*i18n*/ 'Quest #{number} is already over', { number });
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

  /** Quests finished and won, and the longest run of wins on days in a row (achievements). */
  questRecord(userId: string): { finished: number; wins: number; bestStreak: number } {
    const days = this.db
      .select({ day: dailyAttempts.day, status: dailyAttempts.status })
      .from(dailyAttempts)
      .where(eq(dailyAttempts.userId, userId))
      .all();
    return {
      finished: days.filter((d) => d.status !== 'playing').length,
      wins: days.filter((d) => d.status === 'won').length,
      bestStreak: bestStreakOf(days),
    };
  }

  /** Reads only: today's attempt and streak of `userId`, and how `communityId` (if any) is doing today. */
  questStatus(userId: string, communityId: string | null): DailyQuestStatus {
    const day = dayNumberAt(this.now());
    const row = this.attempt(userId, day);
    const players = communityId ? this.boards.dayPlayers(day, communityId) : [];
    return {
      number: day,
      attempt: row
        ? { status: row.status, stars: questStars(row.status, row.playerMoves, row.safetyNetUsed), playerMoves: row.playerMoves }
        : null,
      streak: this.streak(userId),
      community: { played: players.length, cleared: players.filter((p) => p.status === 'won').length },
    };
  }

  /**
   * Today's recap picture of a Discord chat, for `userId`'s /share there once they finished. Sharing
   * makes them one of the chat's players (as a launch there does), so the picture and its cards count them.
   */
  shareRecap(userId: string, communityId: string, scope: 'server' | 'chat', locale: Locale): Promise<Buffer> {
    const now = this.now();
    this.boards.noteMember(communityId, userId, now);
    return recapPng(this.boards.recapData(dayNumberAt(now), communityId, scope), locale);
  }

  private view(row: AttemptRow): DailyAttemptView {
    const moves = splitMoves(row.moves);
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
      stars: questStars(row.status, row.playerMoves, row.safetyNetUsed),
      quality: decodeQuality(row.quality),
      // A won game leaves the bot with nothing; before its first look, the seed's eval (player's side) stands in.
      botHealth: row.status === 'won' ? 0 : botHealthOf(row.botCp ?? -this.challengeOf(row.day).position.eval),
      safetyNetUsed: row.safetyNetUsed,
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
