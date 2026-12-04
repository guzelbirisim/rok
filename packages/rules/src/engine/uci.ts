/** Pure UCI helpers: engine request/result types, command building and output parsing. No worker code here. */

/** Engine score from the side to move's point of view: centipawns, or moves until mate (negative = getting mated). */
export type EngineScore = { cp: number } | { mate: number };

export interface EngineLine {
  depth: number;
  /** 1-based line number when MultiPV > 1. */
  multipv: number;
  score: EngineScore;
  /** Principal variation in UCI moves. */
  pv: string[];
  nodes: number | null;
}

export interface SearchLimits {
  depth?: number;
  movetime?: number;
  nodes?: number;
}

export interface SearchRequest extends SearchLimits {
  fen: string;
  /** UCI moves played from `fen`. */
  moves?: readonly string[];
  /** Number of best lines to report (default 1). */
  multipv?: number;
  /** Stockfish "Skill Level" 0-20 (default 20, full strength). */
  skill?: number;
}

export interface SearchResult {
  /** null when the side to move has no legal moves. */
  bestmove: string | null;
  /** Latest line per MultiPV slot; index 0 is the best line. Scores are from the side to move. */
  lines: EngineLine[];
}

/** Search depth used when a request sets no limit at all. */
export const DEFAULT_DEPTH = 12;

function readScore(kind: string | undefined, raw: string | undefined): EngineScore | null {
  const value = Number(raw);
  if (!Number.isFinite(value)) return null;
  if (kind === 'cp') return { cp: value };
  if (kind === 'mate') return { mate: value };
  return null;
}

/**
 * Parses an `info` line that carries a score. Returns null for lines without one
 * (`info string ...`, `currmove` updates) and for lowerbound/upperbound lines, which are
 * only partial results from an aspiration window.
 */
export function parseInfo(line: string): EngineLine | null {
  const t = line.trim().split(/\s+/);
  if (t[0] !== 'info' || t[1] === 'string') return null;
  let depth: number | null = null;
  let multipv = 1;
  let score: EngineScore | null = null;
  let nodes: number | null = null;
  let pv: string[] = [];
  for (let i = 1; i < t.length; i++) {
    switch (t[i]) {
      case 'depth':
        depth = Number(t[++i]);
        break;
      case 'multipv':
        multipv = Number(t[++i]);
        break;
      case 'nodes':
        nodes = Number(t[++i]);
        break;
      case 'score': {
        score = readScore(t[i + 1], t[i + 2]);
        i += 2;
        if (t[i + 1] === 'lowerbound' || t[i + 1] === 'upperbound') return null;
        break;
      }
      case 'pv':
        pv = t.slice(i + 1);
        i = t.length;
        break;
    }
  }
  if (depth === null || !Number.isFinite(depth) || !score) return null;
  return { depth, multipv, score, pv, nodes };
}

/** `bestmove e2e4 ponder e7e5` -> "e2e4"; "(none)" (no legal moves) -> null; undefined if not a bestmove line. */
export function parseBestMove(line: string): string | null | undefined {
  const t = line.trim().split(/\s+/);
  if (t[0] !== 'bestmove') return undefined;
  const move = t[1];
  return !move || move === '(none)' ? null : move;
}

export function positionCommand(fen: string, moves: readonly string[] = []): string {
  return `position fen ${fen}${moves.length ? ` moves ${moves.join(' ')}` : ''}`;
}

/** Several limits may be combined; the engine stops at whichever comes first. No limit = DEFAULT_DEPTH. */
export function goCommand(limits: SearchLimits): string {
  const parts = ['go'];
  if (limits.depth !== undefined) parts.push('depth', String(limits.depth));
  if (limits.movetime !== undefined) parts.push('movetime', String(limits.movetime));
  if (limits.nodes !== undefined) parts.push('nodes', String(limits.nodes));
  if (parts.length === 1) parts.push('depth', String(DEFAULT_DEPTH));
  return parts.join(' ');
}

export function setOptionCommand(name: string, value: string | number): string {
  return `setoption name ${name} value ${value}`;
}

/**
 * The commands for one search on an engine whose current options are `current` (updated in
 * place), so unchanged options are not re-sent.
 */
export function searchCommands(req: SearchRequest, current: Map<string, string>): string[] {
  const commands: string[] = [];
  const options: [string, number][] = [
    ['MultiPV', req.multipv ?? 1],
    ['Skill Level', req.skill ?? 20],
  ];
  for (const [name, value] of options) {
    const v = String(value);
    if (current.get(name) === v) continue;
    current.set(name, v);
    commands.push(setOptionCommand(name, v));
  }
  commands.push(positionCommand(req.fen, req.moves), goCommand(req));
  return commands;
}

/**
 * Collects one search's output line by line. `push` returns the finished result on the
 * `bestmove` line and undefined before it. `onLines` gets the latest line of every MultiPV slot,
 * best first, each time one of them changes, so a UI can show all lines while the engine deepens.
 */
export function createSearchCollector(onLines?: (lines: EngineLine[]) => void): { push(line: string): SearchResult | undefined } {
  const lines: EngineLine[] = [];
  return {
    push(line) {
      const info = parseInfo(line);
      // Lines without moves ("score mate 0", a search cut off at once) can't be shown or played.
      if (info && info.pv.length > 0) {
        lines[info.multipv - 1] = info;
        onLines?.(lines.filter((l) => l !== undefined));
        return undefined;
      }
      const best = parseBestMove(line);
      if (best === undefined) return undefined;
      return { bestmove: best, lines: lines.filter((l) => l !== undefined) };
    },
  };
}

/** Score as comparable centipawns; mates rank above any material and sooner mates rank higher. */
export function scoreValue(score: EngineScore): number {
  if ('cp' in score) return score.cp;
  return score.mate > 0 ? 100_000 - score.mate : -100_000 - score.mate;
}
