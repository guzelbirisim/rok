import type { I18n } from '@lingui/core';
import {
  answerQuiz,
  epochDay,
  newCard,
  otherSide,
  REPERTOIRE_LEVEL_CARDS,
  repertoireLevel,
  reviewCard,
  START_FEN,
  sideOf,
  toWhiteEval,
  uciToMove,
  winPercentFor,
} from '@rok/rules';
import type {
  CourseStep,
  CourseSummary,
  CourseView,
  GameRecord,
  LibraryPuzzle,
  LinePreview,
  LineWarning,
  OpeningColor,
  OpeningCourseId,
  OpeningQuizInput,
  PlayerInfo,
  PopularMove,
  QuizAnswerView,
  RepertoireAddLineInput,
  RepertoireAnswerView,
  RepertoireCardView,
  RepertoireGameOption,
  RepertoireLineView,
  RepertoireNoticeView,
  RepertoireView,
  TrapLevelView,
} from '@rok/shared';
import { DEFAULT_LOCALE, type Locale } from '@rok/shared';
import { Chess } from 'chess.js';
import { and, asc, desc, eq, lte } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { type ChessEngine, EngineBusyError } from '../../engine/engine';
import { i18nFor, UserError } from '../../i18n';
import type { EventBus } from '../../platform/events';
import { newId } from '../../platform/ids';
import type { GamesService } from '../games/service';
import { localizeLesson, type Translate, translator } from '../learn/localize';
import type { LearnService } from '../learn/service';
import { trapsForLevel } from './content/traps';
import { courses, coursesFor, moveNumber, pgnText, type ResolvedCourse } from './courses';
import { epdOf, fenOf, loadBook, loadPopular, positionsOf, sanOf } from './lines';
import { bookPart, findDeviation, type LineCard, lineCards, ownTurn, repertoireTree } from './repertoire';
import { openingQuiz, repertoireCards, repertoireLines, repertoireNotices } from './schema';

declare module '../../platform/events' {
  interface AppEvents {
    /** The coach stored a review of one of the player's games (emitted by modules/coach). */
    'coach.reviewed': { userId: string; gameId: string };
  }
}

export interface OpeningsServiceDeps {
  db: Db;
  engine: ChessEngine;
  games: GamesService;
  learn: LearnService;
  events: EventBus;
  /** Library puzzles by theme and rating band (the puzzles service); traps mix in `opening` puzzles. */
  pickPuzzles?: (themes: readonly string[], band: { min: number; max: number }, n: number) => LibraryPuzzle[];
  now?: () => number;
}

/** Spec: a line move that gives away this much win% is flagged ("Stockfish prefers Nf3 here"). */
export const WARN_DROP = 8;
/** Engine depth for checking a player's own line moves and suggesting replies. */
export const CHECK_DEPTH = 16;
/** Graded answers per trap level; library puzzles fill what the two traps leave. */
const TRAP_LEVEL_TOTAL = 10;
const TRAP_BANDS = [
  { min: 600, max: 900 },
  { min: 800, max: 1100 },
  { min: 1000, max: 1300 },
  { min: 1200, max: 1500 },
  { min: 1400, max: 1700 },
];
const MAX_LINES = 60;
const DUE_PREVIEW = 4;
const POPULAR_SHOWN = 4;

type LineRow = typeof repertoireLines.$inferSelect;
type CardRow = typeof repertoireCards.$inferSelect;

/** The player's color in a stored game, or null when they didn't play it. */
export function colorIn(game: Pick<GameRecord, 'white' | 'black'>, userId: string): OpeningColor | null {
  const plays = (p: PlayerInfo) =>
    (p.kind === 'user' && p.user.id === userId) || (p.kind === 'team' && p.members.some((m) => m.id === userId));
  if (plays(game.white)) return 'white';
  if (plays(game.black)) return 'black';
  return null;
}

function playerName(p: PlayerInfo, i18n: I18n): string {
  if (p.kind === 'user') return p.user.name;
  if (p.kind === 'ai') return i18n._('Bot level {level}', { level: p.level });
  return p.name;
}

/** An opening name from the book in the viewer's language, when our catalog has that exact name; else as it is. */
function openingName(name: string, i18n: I18n): string {
  return name in i18n.messages ? i18n._(name) : name;
}

/**
 * A line's name in the viewer's language. Course lines are stored with the English course title, so they take
 * the translated title; lines from games and the player's own names go through `openingName`.
 */
function lineName(line: Pick<LineRow, 'name' | 'source'>, i18n: I18n): string {
  const course = line.source.startsWith('course:') ? courses().get(line.source.slice(7) as OpeningCourseId) : undefined;
  return course && course.source.title in i18n.messages ? i18n._(course.source.title) : openingName(line.name, i18n);
}

/**
 * Opening courses with their quiz, the player's repertoire with Leitner reviews, notices when a game left the
 * repertoire, and the trap levels. Progress (course stars, the repertoire skill level) goes through LearnService.record.
 */
export class OpeningsService {
  private readonly db: Db;
  private readonly engine: ChessEngine;
  private readonly games: GamesService;
  private readonly learn: LearnService;
  private readonly pickPuzzles: OpeningsServiceDeps['pickPuzzles'];
  private readonly now: () => number;

  constructor(deps: OpeningsServiceDeps) {
    this.db = deps.db;
    this.engine = deps.engine;
    this.games = deps.games;
    this.learn = deps.learn;
    this.pickPuzzles = deps.pickPuzzles;
    this.now = deps.now ?? (() => Date.now());
    deps.events.on('coach.reviewed', ({ userId, gameId }) => {
      // Background work: a failed check only means no notice for this game.
      this.checkGame(userId, gameId).catch(() => {});
    });
  }

  private today(): number {
    return epochDay(this.now());
  }

  // Names

  /**
   * The opening a game reached (deepest named position, so transpositions count) and the course for that
   * side whose line it followed longest, if it followed at least the course's defining moves.
   */
  openingOf(moves: readonly string[], color: OpeningColor): { name: string; eco: string; course: OpeningCourseId | null } | null {
    const { epds } = positionsOf(moves, 40);
    const named = loadBook().deepest(epds);
    if (!named) return null;
    let course: OpeningCourseId | null = null;
    let best = 0;
    for (const c of coursesFor(color)) {
      let n = 0;
      while (n < c.steps.length && c.steps[n]?.uci === moves[n]) n++;
      if (n >= c.source.startPlies && n > best) {
        best = n;
        course = c.source.id;
      }
    }
    return { name: named.name, eco: named.eco, course };
  }

  // Courses

  courses(userId: string, locale: Locale = DEFAULT_LOCALE): CourseSummary[] {
    const learned = this.learnedPlies(userId);
    const stars = this.courseStars(userId);
    const lines = this.lineRows(userId);
    const t = translator(locale);
    return [...courses().values()].map((c) => this.summary(c, learned, stars, lines, t));
  }

  course(userId: string, id: OpeningCourseId, locale: Locale = DEFAULT_LOCALE): CourseView {
    const c = this.resolved(id);
    const learned = this.learnedPlies(userId);
    const t = translator(locale);
    const summary = this.summary(c, learned, this.courseStars(userId), this.lineRows(userId), t);
    const done = learned.get(id) ?? new Set<number>();
    const steps: CourseStep[] = c.steps.map((s) => ({
      uci: s.uci,
      san: s.san,
      number: s.number,
      own: s.own,
      text: s.note === null ? null : t(s.note),
      popular: s.own ? this.popular(s.fen, s.uci) : [],
      learned: s.own && done.has(s.ply),
    }));
    return { ...summary, steps };
  }

  quiz(userId: string, input: OpeningQuizInput): QuizAnswerView {
    const c = this.resolved(input.course);
    if (!c.ownPlies.includes(input.ply)) throw new UserError('BAD_REQUEST', /*i18n*/ 'That move is not one of yours in this course.');
    const today = this.today();
    const where = and(eq(openingQuiz.userId, userId), eq(openingQuiz.course, input.course), eq(openingQuiz.ply, input.ply));
    const old = this.db.select().from(openingQuiz).where(where).get();
    const next = answerQuiz({ firstDay: old?.firstDay ?? null, learned: old?.learned ?? false }, input.correct, today);
    const row = { firstDay: next.firstDay, learned: next.learned, updatedAt: this.now() };
    this.db
      .insert(openingQuiz)
      .values({ userId, course: input.course, ply: input.ply, ...row })
      .onConflictDoUpdate({ target: [openingQuiz.userId, openingQuiz.course, openingQuiz.ply], set: row })
      .run();
    return { learned: next.learned, learnedMoves: this.learnedPlies(userId).get(input.course)?.size ?? 0 };
  }

  private resolved(id: OpeningCourseId): ResolvedCourse {
    const c = courses().get(id);
    if (!c) throw new UserError('NOT_FOUND', /*i18n*/ 'That course does not exist.');
    return c;
  }

  private summary(
    c: ResolvedCourse,
    learned: Map<string, Set<number>>,
    stars: Map<string, number>,
    lines: LineRow[],
    t: Translate,
  ): CourseSummary {
    return {
      id: c.source.id,
      title: t(c.source.title),
      color: c.source.color,
      summary: t(c.source.summary),
      start: c.start,
      ownMoves: c.ownPlies.length,
      learned: learned.get(c.source.id)?.size ?? 0,
      stars: stars.get(c.source.id) ?? 0,
      inRepertoire: lines.some((l) => l.source === `course:${c.source.id}`),
    };
  }

  private learnedPlies(userId: string): Map<string, Set<number>> {
    const rows = this.db
      .select({ course: openingQuiz.course, ply: openingQuiz.ply })
      .from(openingQuiz)
      .where(and(eq(openingQuiz.userId, userId), eq(openingQuiz.learned, true)))
      .all();
    const map = new Map<string, Set<number>>();
    for (const r of rows) map.set(r.course, (map.get(r.course) ?? new Set()).add(r.ply));
    return map;
  }

  private courseStars(userId: string): Map<string, number> {
    const best = this.learn.bestStars(userId, 'opening');
    return new Map(Object.entries(best).map(([item, stars]) => [item.slice('opening/'.length), stars]));
  }

  /** "Popular here": the sampled moves in a position, the course move always included. */
  private popular(fen: string, courseMove: string): PopularMove[] {
    const epd = epdOf(fen);
    const sample = loadPopular().positions[epd];
    const book = loadBook();
    const total = sample?.n ?? 0;
    const moves = sample?.moves ?? [];
    const list = moves.slice(0, POPULAR_SHOWN);
    if (!list.some(([uci]) => uci === courseMove)) {
      const own = moves.find(([uci]) => uci === courseMove) ?? [courseMove, 0];
      list.splice(Math.min(list.length, POPULAR_SHOWN - 1), 1, own);
    }
    return list.map(([uci, count]) => {
      const chess = new Chess(fen);
      const move = chess.move(uciToMove(uci));
      return {
        uci,
        san: move.san,
        name: book.name(epdOf(chess.fen()))?.name ?? null,
        share: total > 0 ? Math.round((count * 100) / total) : 0,
      };
    });
  }

  // Repertoire

  repertoire(userId: string, locale: Locale = DEFAULT_LOCALE): RepertoireView {
    const i18n = i18nFor(locale);
    const today = this.today();
    const lines = this.lineRows(userId);
    const cards = this.cardRows(userId);
    const byKey = new Map(cards.map((c) => [`${c.color} ${c.epd}`, c]));
    const learnedCards = cards.filter((c) => c.box >= 2).length;
    const level = repertoireLevel(learnedCards);
    const due = cards.filter((c) => c.dueDay <= today).sort((a, b) => a.dueDay - b.dueDay || a.updatedAt - b.updatedAt);
    return {
      lines: lines.map((l) => this.lineView(l, byKey, today, i18n)),
      dueCount: due.length,
      due: due.slice(0, DUE_PREVIEW).map((c) => this.cardView(c, lines, i18n)),
      notices: this.noticeViews(userId, i18n),
      learnedCards,
      level,
      nextLevelAt: REPERTOIRE_LEVEL_CARDS[level] ?? null,
    };
  }

  /** Every due card, oldest first, for a review session. */
  due(userId: string, locale: Locale = DEFAULT_LOCALE): RepertoireCardView[] {
    const i18n = i18nFor(locale);
    const lines = this.lineRows(userId);
    return this.db
      .select()
      .from(repertoireCards)
      .where(and(eq(repertoireCards.userId, userId), lte(repertoireCards.dueDay, this.today())))
      .orderBy(asc(repertoireCards.dueDay), asc(repertoireCards.updatedAt))
      .limit(100)
      .all()
      .map((c) => this.cardView(c, lines, i18n));
  }

  addLine(userId: string, input: RepertoireAddLineInput, locale: Locale = DEFAULT_LOCALE): RepertoireView {
    let color: OpeningColor;
    let moves: string[];
    let name: string;
    let source: string;
    if (input.kind === 'course') {
      const c = this.resolved(input.course);
      ({ color } = c.source);
      moves = c.steps.map((s) => s.uci);
      name = c.source.title.replace(/^The /, '');
      source = `course:${c.source.id}`;
    } else {
      ({ color, moves, name, source } = input);
    }
    let cards: LineCard[];
    try {
      cards = lineCards(moves, color);
    } catch {
      throw new UserError('BAD_REQUEST', /*i18n*/ 'That line has an illegal move.');
    }
    if (cards.length === 0) throw new UserError('BAD_REQUEST', /*i18n*/ 'The line needs at least one of your moves.');
    const lines = this.lineRows(userId);
    const joined = moves.join(' ');
    if (lines.some((l) => l.color === color && l.moves === joined))
      throw new UserError('CONFLICT', /*i18n*/ 'That line is already in your repertoire.');
    if (lines.length >= MAX_LINES)
      throw new UserError('BAD_REQUEST', /*i18n*/ 'Your repertoire is full ({max} lines).', { max: MAX_LINES });

    const now = this.now();
    const today = this.today();
    this.db.transaction((tx) => {
      tx.insert(repertoireLines).values({ id: newId(), userId, color, name, moves: joined, source, createdAt: now }).run();
      for (const card of cards) {
        const key = and(eq(repertoireCards.userId, userId), eq(repertoireCards.color, color), eq(repertoireCards.epd, card.epd));
        const old = tx.select().from(repertoireCards).where(key).get();
        if (old) {
          if (!old.moves.includes(card.uci))
            tx.update(repertoireCards)
              .set({ moves: [...old.moves, card.uci], updatedAt: now })
              .where(key)
              .run();
          continue;
        }
        const fresh = newCard(today);
        tx.insert(repertoireCards)
          .values({ userId, color, epd: card.epd, moves: [card.uci], box: fresh.box, dueDay: fresh.due, lastAnswer: null, updatedAt: now })
          .run();
      }
      if (source.startsWith('notice:'))
        tx.update(repertoireNotices)
          .set({ dismissed: true })
          .where(and(eq(repertoireNotices.userId, userId), eq(repertoireNotices.id, source.slice('notice:'.length))))
          .run();
    });
    return this.repertoire(userId, locale);
  }

  /** Removes a line and the cards no other line of that color still asks about. */
  removeLine(userId: string, lineId: string, locale: Locale = DEFAULT_LOCALE): RepertoireView {
    const lines = this.lineRows(userId);
    const line = lines.find((l) => l.id === lineId);
    if (!line) throw new UserError('NOT_FOUND', /*i18n*/ 'That line is not in your repertoire.');
    const rest = lines.filter((l) => l.id !== lineId && l.color === line.color);
    const tree = repertoireTree(
      rest.map((l) => l.moves.split(' ')),
      line.color,
    );
    this.db.transaction((tx) => {
      tx.delete(repertoireLines).where(eq(repertoireLines.id, lineId)).run();
      for (const card of lineCards(line.moves.split(' '), line.color)) {
        const key = and(eq(repertoireCards.userId, userId), eq(repertoireCards.color, line.color), eq(repertoireCards.epd, card.epd));
        const keep = tree.cards.get(card.epd);
        if (!keep) tx.delete(repertoireCards).where(key).run();
        else tx.update(repertoireCards).set({ moves: keep }).where(key).run();
      }
    });
    return this.repertoire(userId, locale);
  }

  answer(userId: string, epd: string, uci: string): RepertoireAnswerView {
    const cards = this.db
      .select()
      .from(repertoireCards)
      .where(and(eq(repertoireCards.userId, userId), eq(repertoireCards.epd, epd)))
      .all();
    const card = cards[0];
    if (!card) throw new UserError('NOT_FOUND', /*i18n*/ 'That position is not in your repertoire.');
    const today = this.today();
    const correct = card.moves.includes(uci);
    const next = reviewCard({ box: card.box, due: card.dueDay }, correct, today);
    this.db
      .update(repertoireCards)
      .set({ box: next.box, dueDay: next.due, lastAnswer: uci, updatedAt: this.now() })
      .where(and(eq(repertoireCards.userId, userId), eq(repertoireCards.color, card.color), eq(repertoireCards.epd, epd)))
      .run();
    if (correct && next.box === 2) this.syncSkill(userId);
    const fen = fenOf(epd);
    return {
      correct,
      expected: card.moves.map((m) => ({ uci: m, san: sanOf(fen, m) })),
      box: next.box,
      inDays: next.due - today,
      dueCount: this.db
        .select({ epd: repertoireCards.epd })
        .from(repertoireCards)
        .where(and(eq(repertoireCards.userId, userId), lte(repertoireCards.dueDay, today)))
        .all().length,
    };
  }

  dismiss(userId: string, noticeId: string, locale: Locale = DEFAULT_LOCALE): RepertoireView {
    this.db
      .update(repertoireNotices)
      .set({ dismissed: true })
      .where(and(eq(repertoireNotices.userId, userId), eq(repertoireNotices.id, noticeId)))
      .run();
    return this.repertoire(userId, locale);
  }

  /** The player's recent standard games from the start position, to pick a line from. Chaos games play by other rules. */
  recentGames(userId: string, locale: Locale = DEFAULT_LOCALE): RepertoireGameOption[] {
    const book = loadBook();
    const i18n = i18nFor(locale);
    return this.games
      .listForUser(userId, 30)
      .games.filter((summary) => !summary.meta?.chaos)
      .map((summary) => this.games.get(summary.id))
      .filter((g): g is GameRecord => g !== null && epdOf(g.initialFen) === epdOf(START_FEN) && g.moves.length >= 2)
      .flatMap((g) => {
        const color = colorIn(g, userId);
        if (!color) return [];
        const named = book.deepest(positionsOf(g.moves, 30).epds);
        return [
          {
            id: g.id,
            color,
            opponent: playerName(color === 'white' ? g.black : g.white, i18n),
            opening: named ? openingName(named.name, i18n) : null,
            endedAt: g.endedAt,
          },
        ];
      })
      .slice(0, 12);
  }

  /** A line from a stored game (book moves, at most 12 own moves), with Stockfish's warnings. */
  async fromGame(userId: string, gameId: string, locale: Locale = DEFAULT_LOCALE): Promise<LinePreview> {
    const game = this.games.get(gameId);
    const color = game ? colorIn(game, userId) : null;
    if (!game || !color) throw new UserError('NOT_FOUND', /*i18n*/ 'That game is not one of yours.');
    if (game.meta?.chaos) throw new UserError('BAD_REQUEST', /*i18n*/ "Chaos games play by other rules, so they can't become a line.");
    if (epdOf(game.initialFen) !== epdOf(START_FEN))
      throw new UserError('BAD_REQUEST', /*i18n*/ 'That game did not start from the normal position.');
    const book = loadBook();
    const moves = bookPart(game.moves, color, (m) => book.inBook(m));
    if (moves.length === 0) throw new UserError('BAD_REQUEST', /*i18n*/ 'That game left the known openings right away.');
    const { epds, sans } = positionsOf(moves);
    const i18n = i18nFor(locale);
    const name = book.deepest(epds)?.name ?? i18n._('Line from your game');
    return { color, name, moves, sans, warnings: await this.checkLine(userId, moves, color), source: `game:${game.id}` };
  }

  /** Stockfish's verdict on every own move of a line: the ones that lose 8 win% or more. */
  async checkLine(userId: string, moves: readonly string[], color: OpeningColor): Promise<LineWarning[]> {
    const { fens } = positionsOf(moves);
    const owner = `openings:${userId}`;
    const warnings: LineWarning[] = [];
    try {
      for (let ply = 0; ply < moves.length; ply++) {
        if (!ownTurn(color, ply)) continue;
        const fen = fens[ply] as string;
        const played = moves[ply] as string;
        const best = await this.engine.search({ fen, depth: CHECK_DEPTH }, { owner });
        const top = best.lines[0];
        if (!top || !best.bestmove || best.bestmove === played) continue;
        const reply = (await this.engine.search({ fen, moves: [played], depth: CHECK_DEPTH }, { owner })).lines[0];
        if (!reply) continue;
        const side = sideOf(fen.split(' ')[1] as 'w' | 'b');
        const drop = winPercentFor(toWhiteEval(top.score, side), side) - winPercentFor(toWhiteEval(reply.score, otherSide(side)), side);
        if (drop < WARN_DROP) continue;
        warnings.push({
          ply,
          played: { uci: played, san: sanOf(fen, played) },
          best: { uci: best.bestmove, san: sanOf(fen, best.bestmove) },
          drop: Math.round(drop),
        });
      }
    } catch (err) {
      if (err instanceof EngineBusyError)
        throw new UserError('TOO_MANY_REQUESTS', /*i18n*/ 'The computer is busy right now. Try again in a moment.');
      throw err;
    }
    return warnings;
  }

  /**
   * After the coach reviews a game: if the player left their own line, that card is due today and a notice
   * appears; if the opponent played something the repertoire doesn't cover, the notice offers Stockfish's reply.
   */
  async checkGame(userId: string, gameId: string): Promise<void> {
    const game = this.games.get(gameId);
    const color = game ? colorIn(game, userId) : null;
    if (!game || !color || game.meta?.chaos || epdOf(game.initialFen) !== epdOf(START_FEN)) return;
    const seen = this.db
      .select({ id: repertoireNotices.id })
      .from(repertoireNotices)
      .where(and(eq(repertoireNotices.userId, userId), eq(repertoireNotices.gameId, gameId)))
      .get();
    if (seen) return;
    const lines = this.lineRows(userId).filter((l) => l.color === color);
    if (lines.length === 0) return;
    const deviation = findDeviation(
      game.moves,
      color,
      repertoireTree(
        lines.map((l) => l.moves.split(' ')),
        color,
      ),
    );
    if (!deviation) return;
    let suggested: string | null;
    if (deviation.kind === 'left-line') {
      suggested = deviation.expected;
      this.db
        .update(repertoireCards)
        .set({ dueDay: this.today(), updatedAt: this.now() })
        .where(and(eq(repertoireCards.userId, userId), eq(repertoireCards.color, color), eq(repertoireCards.epd, deviation.epd)))
        .run();
    } else {
      const result = await this.engine.search({ fen: deviation.fen, depth: CHECK_DEPTH }, { owner: `openings:${userId}`, priority: 'low' });
      suggested = result.bestmove;
    }
    this.db
      .insert(repertoireNotices)
      .values({ id: newId(), userId, gameId, ply: deviation.ply, kind: deviation.kind, suggestedMove: suggested, createdAt: this.now() })
      .run();
  }

  private noticeViews(userId: string, i18n: I18n): RepertoireNoticeView[] {
    const rows = this.db
      .select()
      .from(repertoireNotices)
      .where(and(eq(repertoireNotices.userId, userId), eq(repertoireNotices.dismissed, false)))
      .orderBy(desc(repertoireNotices.createdAt))
      .limit(5)
      .all();
    return rows.flatMap((n): RepertoireNoticeView[] => {
      const game = this.games.get(n.gameId);
      const color = game ? colorIn(game, userId) : null;
      if (!game || !color) return [];
      const { fens, sans, epds } = positionsOf(game.moves, n.ply + 1);
      const named = loadBook().deepest(epds)?.name;
      const name = named ? openingName(named, i18n) : i18n._('Line from your game');
      const fen = fens[n.ply];
      const played = sans[n.ply];
      if (!fen) return [];
      const suggestedSan = n.suggestedMove ? sanOf(fen, n.suggestedMove) : undefined;
      const opponent = playerName(color === 'white' ? game.black : game.white, i18n);
      const number = moveNumber(n.ply);
      const suggested = n.suggestedMove && suggestedSan ? { uci: n.suggestedMove, san: suggestedSan } : null;
      const yours = `${number}${suggestedSan ?? '?'}`;
      if (n.kind === 'left-line') {
        return [
          {
            id: n.id,
            gameId: n.gameId,
            kind: n.kind,
            color,
            text: i18n._('Against {opponent} you played {played}. Your repertoire plays {yours}, so that position is due today.', {
              opponent,
              played: `${number}${played ?? '?'}`,
              yours,
            }),
            suggested,
            line: null,
            name,
          },
        ];
      }
      const text =
        n.ply > 0
          ? i18n._("{opponent} played {theirs}, which your repertoire doesn't cover. Stockfish suggests {yours}.", {
              opponent,
              theirs: `${moveNumber(n.ply - 1)}${sans[n.ply - 1] ?? '?'}`,
              yours,
            })
          : i18n._("{opponent} played a move your repertoire doesn't cover. Stockfish suggests {yours}.", { opponent, yours });
      return [
        {
          id: n.id,
          gameId: n.gameId,
          kind: n.kind,
          color,
          text,
          suggested,
          line: suggested ? [...game.moves.slice(0, n.ply), suggested.uci] : null,
          name,
        },
      ];
    });
  }

  private lineRows(userId: string): LineRow[] {
    return this.db.select().from(repertoireLines).where(eq(repertoireLines.userId, userId)).orderBy(asc(repertoireLines.createdAt)).all();
  }

  private cardRows(userId: string): CardRow[] {
    return this.db.select().from(repertoireCards).where(eq(repertoireCards.userId, userId)).all();
  }

  private lineView(line: LineRow, cards: Map<string, CardRow>, today: number, i18n: I18n): RepertoireLineView {
    const moves = line.moves.split(' ');
    const { epds, sans } = positionsOf(moves);
    const own = lineCards(moves, line.color);
    const mine = own.map((c) => cards.get(`${line.color} ${c.epd}`)).filter((c): c is CardRow => c !== undefined);
    const opponentFirst = line.color === 'white' ? 1 : 0;
    const versus = sans[opponentFirst]
      ? i18n._('vs {move}', { move: `${moveNumber(opponentFirst)}${sans[opponentFirst]}` })
      : i18n._('Your first move');
    return {
      id: line.id,
      color: line.color,
      name: lineName(line, i18n),
      versus,
      keyMove: this.keyMove(line, own, epds),
      pgn: pgnText(sans),
      moves,
      positions: own.length,
      due: mine.filter((c) => c.dueDay <= today).length,
      learned: mine.length > 0 && mine.every((c) => c.box >= 2),
      source: line.source,
    };
  }

  /** The own move that makes the line what it is: the course's defining move, else the move that reached its name. */
  private keyMove(line: LineRow, own: LineCard[], epds: string[]): string {
    const course = line.source.startsWith('course:') ? courses().get(line.source.slice(7) as OpeningCourseId) : undefined;
    const label = (c: (typeof own)[number]) => `${moveNumber(c.ply)}${c.san}`;
    if (course) {
      const key = own.filter((c) => c.ply < course.source.startPlies).at(-1);
      if (key) return label(key);
    }
    const book = loadBook();
    const family = line.name.split(':')[0];
    const named = own.find((c) => book.name(epds[c.ply + 1] ?? '')?.name.split(':')[0] === family);
    const fallback = named ?? own.at(-1);
    return fallback ? label(fallback) : '';
  }

  private cardView(card: CardRow, lines: LineRow[], i18n: I18n): RepertoireCardView {
    const fen = fenOf(card.epd);
    let title = i18n._('Your repertoire');
    let lastMove: string | null = null;
    for (const line of lines) {
      if (line.color !== card.color) continue;
      const moves = line.moves.split(' ');
      const { epds, sans } = positionsOf(moves);
      const ply = epds.indexOf(card.epd);
      if (ply < 0) continue;
      lastMove = ply > 0 ? (moves[ply - 1] ?? null) : null;
      title =
        ply > 0
          ? i18n._('{name}: after {move}', { name: lineName(line, i18n), move: `${moveNumber(ply - 1)}${sans[ply - 1]}` })
          : i18n._('{name}: first move', { name: lineName(line, i18n) });
      break;
    }
    return { epd: card.epd, fen, color: card.color, title, lastMove, box: card.box, due: card.dueDay };
  }

  /** Raises the "Your repertoire" skill as cards reach box 2 (5, 15, 30, 50, 80 cards), while the skill is open. */
  private syncSkill(userId: string): void {
    const learned = this.db
      .select({ epd: repertoireCards.epd, box: repertoireCards.box })
      .from(repertoireCards)
      .where(eq(repertoireCards.userId, userId))
      .all()
      .filter((c) => c.box >= 2).length;
    const target = repertoireLevel(learned);
    const skill = this.learn.overview(userId).advanced.skills.find((s) => s.id === 'repertoire');
    for (let level = 1; level <= target; level++)
      if (!skill?.passedLevels.includes(level))
        this.learn.record(userId, { item: `skill/repertoire/${level}`, outcome: 'pass', score: 1, total: 1 });
  }

  // Traps

  trapLevel(level: number, locale: Locale = DEFAULT_LOCALE): TrapLevelView {
    const t = translator(locale);
    const traps = trapsForLevel(level).map((l) => localizeLesson(l, t));
    const graded = traps.reduce((n, l) => n + l.steps.filter((s) => s.kind === 'move' || s.kind === 'choose').length, 0);
    const band = TRAP_BANDS[level - 1] ?? { min: 600, max: 900 };
    const puzzles = this.pickPuzzles ? this.pickPuzzles(['opening'], band, Math.max(0, TRAP_LEVEL_TOTAL - graded)) : [];
    return { level, traps, puzzles, total: graded + puzzles.length };
  }
}
