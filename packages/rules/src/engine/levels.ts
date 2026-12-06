import { type SearchRequest, type SearchResult, scoreValue } from './uci';

export interface AiLevel {
  level: number;
  name: string;
  /** Rough playing strength shown to players, from measured move quality and matches between levels. */
  strength: string;
  /** Stockfish "Skill Level", 0-20. Below 20 the engine's `bestmove` is a deliberately imperfect pick. */
  skill: number;
  /** Search depth limit (plies). */
  depth: number;
  /** Search time limit (ms); whichever limit is hit first ends the search. */
  movetime: number;
  /**
   * Candidate lines to consider; 1 = always play the engine's choice. `ALL_MOVES` scores every legal
   * move, so the level can pick any of them, blunders included.
   */
  multipv: number;
  /**
   * How freely a weaker candidate gets picked, in centipawns: a move that loses
   * `temperature` cp versus the best is e^-1 (~37%) as likely. Ignored when multipv is 1.
   */
  temperature: number;
}

/** Stockfish's MultiPV maximum; above any position's number of legal moves (218 at most). */
export const ALL_MOVES = 256;

/**
 * Computer strength by level, calibrated by measurement: levels 1-8 each score roughly 70-80% against
 * the one below in engine-vs-engine matches (Master is a deliberately bigger step, about 88%), and the
 * `strength` labels match how often people of that rating blunder and how much they lose per move.
 * Levels 1-8 score all legal moves with a shallow search and draw one, weighted by
 * e^(-loss / temperature), so mistakes are moves that look fine at that depth. Level 9 is Stockfish at
 * full strength, far above the rest of the ladder, for players who want the real thing.
 *
 * Levels 1-3 search one ply (plus captures), so they see a piece that hangs right now but nothing
 * deeper; with a high temperature they still leave pieces en prise and pass up free material, like
 * real beginners. Their Skill Level 0 makes the engine's own pick close to random, and that pick gets
 * extra weight in `pickMove`, which adds the odd careless move. From level 4 the engine's pick is its
 * honest best, and deeper searches with cooler temperatures take over. Depth is the limit that
 * matters, so a slow device plays the same moves; `movetime` is only a safety cap (level 9 is the
 * exception: it thinks for its full time, so it plays a little weaker on slow devices).
 */
export const AI_LEVELS: readonly AiLevel[] = [
  { level: 1, name: 'First steps', strength: 'about 300', skill: 0, depth: 1, movetime: 500, multipv: ALL_MOVES, temperature: 150 },
  { level: 2, name: 'Beginner', strength: 'about 500', skill: 0, depth: 1, movetime: 500, multipv: ALL_MOVES, temperature: 100 },
  { level: 3, name: 'Casual', strength: 'about 700', skill: 0, depth: 1, movetime: 500, multipv: ALL_MOVES, temperature: 60 },
  { level: 4, name: 'Improving', strength: 'about 900', skill: 20, depth: 2, movetime: 800, multipv: ALL_MOVES, temperature: 100 },
  { level: 5, name: 'Club player', strength: 'about 1200', skill: 20, depth: 2, movetime: 800, multipv: ALL_MOVES, temperature: 70 },
  { level: 6, name: 'Strong club', strength: 'about 1600', skill: 20, depth: 3, movetime: 1000, multipv: ALL_MOVES, temperature: 55 },
  { level: 7, name: 'Expert', strength: 'about 1900', skill: 20, depth: 3, movetime: 1000, multipv: ALL_MOVES, temperature: 35 },
  { level: 8, name: 'Master', strength: '2200+', skill: 20, depth: 4, movetime: 1500, multipv: ALL_MOVES, temperature: 20 },
  { level: 9, name: 'Grandmaster', strength: '2800+', skill: 20, depth: 18, movetime: 1200, multipv: 1, temperature: 0 },
];

export const MIN_AI_LEVEL = 1;
export const MAX_AI_LEVEL = AI_LEVELS.length;

export function aiLevel(level: number): AiLevel {
  return AI_LEVELS.find((l) => l.level === level) ?? AI_LEVELS[0]!;
}

/** The search settings a level plays with, for a position. */
export function levelSearch(level: AiLevel, fen: string, moves?: readonly string[]): SearchRequest {
  return { fen, moves, skill: level.skill, depth: level.depth, movetime: level.movetime, multipv: level.multipv };
}

/**
 * Chooses the computer's move from a search run with `levelSearch`. A level without candidates
 * (multipv 1) plays Stockfish's `bestmove`. Otherwise it draws from the candidate lines with weight
 * e^(-loss / temperature), and the `bestmove` gets one extra unit of weight. `random` returns a
 * number in [0, 1); injectable for tests.
 */
export function pickMove(result: SearchResult, level: AiLevel, random: () => number = Math.random): string | null {
  const lines = result.lines.filter((l) => l.pv[0] !== undefined);
  if (level.multipv <= 1 || level.temperature <= 0 || lines.length < 2) return result.bestmove ?? lines[0]?.pv[0] ?? null;

  const top = Math.max(...lines.map((l) => scoreValue(l.score)));
  const candidates = lines.map((l) => ({ move: l.pv[0]!, weight: Math.exp((scoreValue(l.score) - top) / level.temperature) }));
  if (result.bestmove) {
    const own = candidates.find((c) => c.move === result.bestmove);
    if (own) own.weight += 1;
    else candidates.push({ move: result.bestmove, weight: 1 });
  }
  let r = random() * candidates.reduce((sum, c) => sum + c.weight, 0);
  for (const c of candidates) {
    r -= c.weight;
    if (r < 0) return c.move;
  }
  return candidates[candidates.length - 1]!.move;
}
