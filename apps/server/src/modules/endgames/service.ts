import {
  bestEndgameMove,
  botEndgameMove,
  buildTables,
  type EndgameTables,
  kingBox,
  probeEndgame,
  readEndgameFen,
  scoreEndgameMoves,
  scoreValue,
  uciToMove,
} from '@rok/rules';
import {
  DEFAULT_LOCALE,
  type DrillId,
  type EndgameDrillView,
  type EndgameExerciseView,
  type EndgameReplyInput,
  type EndgameReplyView,
  type EndgameResult,
  type EndgameSkillId,
  HOLD_MOVES,
  type Locale,
} from '@rok/shared';
import { Chess } from 'chess.js';
import type { Db } from '../../db/client';
import type { ChessEngine } from '../../engine/engine';
import { i18nFor, UserError } from '../../i18n';
import type { Limits } from '../../platform/limits';
import { drillStart } from './drills';
import { MAX_PIECES, TablebaseClient } from './tablebase';
import { exerciseView } from './theory';

export interface EndgamesServiceDeps {
  db: Db;
  engine: ChessEngine;
  /** Empty or missing: no tablebase, the engine defends ("Strong defense"). */
  tablebaseUrl?: string;
  publicUrl: string;
  /** Per-user quota of tablebase API calls (cache hits are free); without it, calls are only queue-limited. */
  limits?: Pick<Limits, 'take'>;
  fetch?: typeof fetch;
  now?: () => number;
  random?: () => number;
  /** Prebuilt tables (tests share one set); built on first use otherwise. */
  tables?: EndgameTables;
}

/** The engine's stand-in depth (spec, Endgames). */
export const FALLBACK_DEPTH = 20;
/** An engine score this far ahead (centipawns, side to move) counts as a win. */
const ENGINE_WIN_CP = 300;

/**
 * Endgame drills and theory (spec, Endgames). 3-piece positions use our own tables, built on first use;
 * anything bigger (the rook endings) asks the tablebase when one is configured, else the engine.
 */
export class EndgamesService {
  private readonly deps: EndgamesServiceDeps;
  private readonly tablebase: TablebaseClient | null;
  private built: EndgameTables | null;

  constructor(deps: EndgamesServiceDeps) {
    this.deps = deps;
    this.built = deps.tables ?? null;
    this.tablebase = deps.tablebaseUrl
      ? new TablebaseClient({ db: deps.db, url: deps.tablebaseUrl, publicUrl: deps.publicUrl, fetch: deps.fetch, now: deps.now })
      : null;
  }

  private get tables(): EndgameTables {
    this.built ??= buildTables();
    return this.built;
  }

  drill(id: DrillId, locale: Locale = DEFAULT_LOCALE): EndgameDrillView {
    const view = drillStart(id, this.tables, this.deps.random ?? Math.random);
    const i18n = i18nFor(locale);
    // The goal text may name HOLD_MOVES; the other drills' texts ignore the value.
    return { ...view, title: i18n._(view.title), intro: i18n._(view.intro), goalText: i18n._(view.goalText, { moves: HOLD_MOVES }) };
  }

  exercise(skill: EndgameSkillId, level: number, index: number, locale: Locale = DEFAULT_LOCALE): EndgameExerciseView {
    return exerciseView(skill, level, index, locale);
  }

  /** The bot's move (`move`) or the player's best move (`hint`), with the position's result for the side to move. */
  async reply(userId: string, { fen, mode }: EndgameReplyInput): Promise<EndgameReplyView> {
    let chess: Chess;
    try {
      chess = new Chess(fen);
    } catch {
      throw new UserError('BAD_REQUEST', /*i18n*/ 'That position is not valid.');
    }
    const pieces = chess
      .board()
      .flat()
      .filter((p) => p).length;
    if (pieces > MAX_PIECES) throw new UserError('BAD_REQUEST', /*i18n*/ 'Endgames have at most 7 pieces.');
    if (chess.isGameOver()) return { move: null, result: chess.isCheckmate() ? 'loss' : 'draw', defense: 'perfect' };

    if (readEndgameFen(fen)) return this.fromTables(fen, mode);

    const entry = await this.tablebase?.lookup(fen, () => this.deps.limits?.take('tablebase', userId) ?? true);
    if (entry) return { move: entry.moves[0]?.uci ?? null, result: entry.result, defense: 'perfect' };

    const search = await this.deps.engine.search({ fen, depth: FALLBACK_DEPTH }, { owner: `endgames:${userId}` });
    const line = search.lines[0];
    let result: EndgameResult | null = null;
    if (line) {
      const value = 'mate' in line.score ? Math.sign(line.score.mate) * 100_000 : scoreValue(line.score);
      result = value >= ENGINE_WIN_CP ? 'win' : value <= -ENGINE_WIN_CP ? 'loss' : 'draw';
    }
    return { move: search.bestmove, result, defense: 'strong' };
  }

  private fromTables(fen: string, mode: EndgameReplyInput['mode']): EndgameReplyView {
    const t = this.tables;
    const result = probeEndgame(t, fen)?.outcome ?? null;
    const move = mode === 'move' ? botEndgameMove(t, fen) : this.boxHint(fen);
    return { move: move?.uci ?? null, result, defense: 'perfect' };
  }

  /**
   * The hint for a queen or rook mate (spec, Endgames): of the fastest mating moves, the one that shrinks
   * the box most. Only the fastest: a box-greedy hint that may cost a move can chase the king in circles
   * and miss par, while this one always mates within it. Outside the mates: the best move.
   */
  private boxHint(fen: string) {
    const moves = scoreEndgameMoves(this.tables, fen) ?? [];
    const best = bestEndgameMove(moves);
    if (best?.outcome !== 'win' || kingBox(fen) === null) return best;
    let pick = best;
    let smallest = Number.POSITIVE_INFINITY;
    for (const m of moves) {
      if (m.outcome !== 'win' || m.plies !== best.plies) continue;
      const size = kingBox(new Chess(fen).move(uciToMove(m.uci)).after)?.size ?? Number.POSITIVE_INFINITY;
      if (size < smallest) {
        smallest = size;
        pick = m;
      }
    }
    return pick;
  }
}
