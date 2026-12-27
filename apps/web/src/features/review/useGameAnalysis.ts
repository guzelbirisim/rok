import { otherSide, type PositionEval, type Side, sideOf, toWhiteEval, uciToMove } from '@rok/rules';
import { Chess } from 'chess.js';
import { useEffect, useState } from 'react';
import { isAbortError } from '@/lib/engine/engine';
import { useEngine } from '@/lib/engine/useEngine';
import { localStore } from '@/lib/storage';

/** Fixed depth keeps results comparable across positions; the time cap only matters on slow phones. */
export const ANALYSIS_DEPTH = 12;
const MAX_MS_PER_POSITION = 2000;
const CACHE_PREFIX = 'chessdc.review.';
/** Moves of the engine's line kept per position, for "The better line". */
const PV_LENGTH = 6;

/** One analyzed position: the verdict plus the start of the engine's line from it. */
export interface AnalyzedPosition extends PositionEval {
  pv: string[];
}

interface CachedAnalysis {
  v: 4;
  depth: number;
  evals: AnalyzedPosition[];
}

export interface AnalyzedGame {
  id: string;
  initialFen: string;
  moves: readonly string[];
}

export interface GameAnalysis {
  /** One entry per position (start + after each move); filled in as the engine goes. */
  evals: readonly (AnalyzedPosition | undefined)[];
  done: number;
  total: number;
  status: 'running' | 'done' | 'error';
  error: string | null;
  retry: () => void;
}

function readCache(id: string, total: number): AnalyzedPosition[] | null {
  try {
    const c = JSON.parse(localStore.get(CACHE_PREFIX + id) ?? 'null') as CachedAnalysis | null;
    return c?.v === 4 && c.depth === ANALYSIS_DEPTH && c.evals.length === total ? c.evals : null;
  } catch {
    return null;
  }
}

/** Blocked or full storage just means the review re-analyzes next time. */
function writeCache(id: string, evals: AnalyzedPosition[]): void {
  const value: CachedAnalysis = { v: 4, depth: ANALYSIS_DEPTH, evals };
  localStore.set(CACHE_PREFIX + id, JSON.stringify(value));
}

/** Side to move per position, plus a ready verdict for positions where the game is over. */
function positionsOf(initialFen: string, moves: readonly string[]): { turn: Side; final: AnalyzedPosition | null }[] {
  const chess = new Chess(initialFen);
  const out: { turn: Side; final: AnalyzedPosition | null }[] = [];
  for (let i = 0; i <= moves.length; i++) {
    const turn = sideOf(chess.turn());
    let final: AnalyzedPosition | null = null;
    if (chess.isCheckmate()) final = { eval: { type: 'mate', moves: 0, winner: otherSide(turn) }, best: null, pv: [] };
    else if (chess.isDraw()) final = { eval: { type: 'cp', value: 0 }, best: null, pv: [] };
    out.push({ turn, final });
    const uci = moves[i];
    if (uci) chess.move(uciToMove(uci));
  }
  return out;
}

/** Runs Stockfish over every position of the game (cached per game id in localStorage). */
export function useGameAnalysis(game: AnalyzedGame): GameAnalysis {
  const { engine, status: engineStatus, error: engineError, retry: retryEngine } = useEngine();
  const total = game.moves.length + 1;
  const [evals, setEvals] = useState<AnalyzedPosition[]>(() => readCache(game.id, total) ?? []);
  const [runError, setRunError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` restarts the run after an error
  useEffect(() => {
    const cached = readCache(game.id, total);
    if (cached) {
      setEvals(cached);
      return;
    }
    if (engineStatus !== 'ready') return;
    const ctrl = new AbortController();
    void (async () => {
      const out: AnalyzedPosition[] = [];
      setEvals([]);
      setRunError(null);
      try {
        await engine.newGame();
        for (const [i, p] of positionsOf(game.initialFen, game.moves).entries()) {
          let ev = p.final;
          if (!ev) {
            const res = await engine.search({
              fen: game.initialFen,
              moves: game.moves.slice(0, i),
              // The second line tells an only move from one of many good ones.
              multipv: 2,
              depth: ANALYSIS_DEPTH,
              movetime: MAX_MS_PER_POSITION,
              signal: ctrl.signal,
            });
            const [top, second] = res.lines;
            ev = {
              eval: top ? toWhiteEval(top.score, p.turn) : { type: 'cp', value: 0 },
              best: res.bestmove,
              second: second ? toWhiteEval(second.score, p.turn) : null,
              pv: top?.pv.slice(0, PV_LENGTH) ?? [],
            };
          }
          out.push(ev);
          setEvals([...out]);
        }
        writeCache(game.id, out);
      } catch (err) {
        if (!isAbortError(err)) setRunError(err instanceof Error ? err.message : String(err));
      }
    })();
    return () => ctrl.abort();
  }, [game.id, game.initialFen, game.moves, total, engine, engineStatus, attempt]);

  const error = engineStatus === 'error' ? engineError : runError;
  return {
    evals,
    done: evals.length,
    total,
    status: error ? 'error' : evals.length === total ? 'done' : 'running',
    error,
    retry: () => {
      setRunError(null);
      retryEngine();
      setAttempt((a) => a + 1);
    },
  };
}
