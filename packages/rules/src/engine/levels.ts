import { type SearchRequest, type SearchResult, scoreValue } from './uci';

export interface AiLevel {
  level: number;
  name: string;
  /** Rough playing strength shown to players; a guess, not a measured rating. */
  strength: string;
  /** Stockfish "Skill Level", 0-20. */
  skill: number;
  /** Search depth limit (plies). */
  depth: number;
  /** Search time limit (ms); whichever limit is hit first ends the search. */
  movetime: number;
  /** Candidate lines to consider; 1 = always play the engine's choice. */
  multipv: number;
  /**
   * How freely a weaker candidate gets picked, in centipawns: a move that loses
   * `temperature` cp versus the best is e^-1 (~37%) as likely. Ignored when multipv is 1.
   */
  temperature: number;
}

/**
 * Computer strength by level. Stockfish's "Skill Level" makes its `bestmove` an imperfect
 * choice (the info lines still rank moves honestly). Even Skill 0 is too sharp for real
 * beginners, so levels 1-4 also look at several candidate moves and may play one of those
 * instead, weighted towards the better ones. Shallow depth and short think time keep the low
 * levels from spotting deep tactics.
 */
export const AI_LEVELS: readonly AiLevel[] = [
  { level: 1, name: 'First steps', strength: 'about 400', skill: 0, depth: 1, movetime: 50, multipv: 6, temperature: 250 },
  { level: 2, name: 'Beginner', strength: 'about 600', skill: 2, depth: 2, movetime: 80, multipv: 5, temperature: 150 },
  { level: 3, name: 'Casual', strength: 'about 800', skill: 4, depth: 3, movetime: 120, multipv: 4, temperature: 80 },
  { level: 4, name: 'Improving', strength: 'about 1000', skill: 6, depth: 5, movetime: 200, multipv: 3, temperature: 35 },
  { level: 5, name: 'Club player', strength: 'about 1300', skill: 9, depth: 8, movetime: 300, multipv: 1, temperature: 0 },
  { level: 6, name: 'Strong club', strength: 'about 1600', skill: 12, depth: 10, movetime: 500, multipv: 1, temperature: 0 },
  { level: 7, name: 'Expert', strength: 'about 1900', skill: 16, depth: 13, movetime: 800, multipv: 1, temperature: 0 },
  { level: 8, name: 'Master', strength: '2200+', skill: 20, depth: 18, movetime: 1200, multipv: 1, temperature: 0 },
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
 * Chooses the computer's move from a search run with `levelSearch`. Levels without MultiPV play
 * Stockfish's (skill-weakened) `bestmove`. Lower levels draw from the candidate lines with weight
 * e^(-loss / temperature), and the `bestmove` gets one extra unit of weight so it stays the most
 * likely single pick. `random` returns a number in [0, 1); injectable for tests.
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
