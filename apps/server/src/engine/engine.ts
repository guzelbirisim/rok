import { aiLevel, levelSearch, pickMove, type SearchRequest, type SearchResult } from '@rok/rules';

export interface SearchOptions {
  /** Aborting skips the search (if queued) or stops it, and rejects with the abort reason. */
  signal?: AbortSignal;
  /**
   * Who is waiting for it (e.g. `daily:<userId>`, `session:<id>`). Queued work is served round-robin
   * per owner and each owner may only queue a few searches, so one busy game can't starve the rest.
   * Without one, the search queues on its own.
   */
  owner?: string;
  /**
   * 'low' for background work nobody is waiting on (daily move quality): it runs only when no
   * normal search waits, or once it has waited a few seconds (EnginePool `lowPriorityAgeMs`).
   * Queue caps, wait limits and abort work the same. Default normal.
   */
  priority?: 'normal' | 'low';
}

export interface ChooseMoveOptions extends SearchOptions {
  /** UCI moves played from `fen`. */
  moves?: readonly string[];
  /** Returns a number in [0, 1); overrides the engine's own source for this pick. */
  random?: () => number;
}

/** The engine's queue is full (overall, or for this owner); the caller should try again shortly. */
export class EngineBusyError extends Error {
  constructor() {
    super('The computer is busy right now. Try again in a moment.');
    this.name = 'EngineBusyError';
  }
}

/** A UCI chess engine the server can ask for analysis and moves. Tests swap in a fake. */
export interface ChessEngine {
  /** Runs one search. Rejects with EngineBusyError when the queue can't take it. */
  search(req: SearchRequest, options?: SearchOptions): Promise<SearchResult>;
  /** The computer's move at `level` (see AI_LEVELS); null when the side to move has no legal moves. */
  chooseMove(fen: string, level: number, options?: ChooseMoveOptions): Promise<string | null>;
  close(): Promise<void>;
}

/** chooseMove for any engine: search with the level's settings, then the level's weighted pick. */
export async function chooseMoveWith(
  engine: Pick<ChessEngine, 'search'>,
  fen: string,
  levelNumber: number,
  options: ChooseMoveOptions,
  random: () => number,
): Promise<string | null> {
  const level = aiLevel(levelNumber);
  const result = await engine.search(levelSearch(level, fen, options.moves), { signal: options.signal, owner: options.owner });
  return pickMove(result, level, options.random ?? random);
}
