import { moveToUci, replayMoves, type SearchRequest, type SearchResult } from '@chessdc/rules';
import { type ChessEngine, type ChooseMoveOptions, chooseMoveWith, type SearchOptions } from './engine';

export type FakeResponder = (req: SearchRequest) => SearchResult | Promise<SearchResult>;

/** The first legal move (in chess.js order) with an even score; null when there is none. */
export function firstLegalMove(req: SearchRequest): SearchResult {
  const move = replayMoves(req.fen, req.moves ?? []).chess.moves({ verbose: true })[0];
  if (!move) return { bestmove: null, lines: [] };
  const uci = moveToUci(move);
  return { bestmove: uci, lines: [{ depth: req.depth ?? 1, multipv: 1, score: { cp: 0 }, pv: [uci], nodes: null }] };
}

/** Engine stand-in for tests: answers every search with `respond` and keeps the requests it saw. */
export class FakeEngine implements ChessEngine {
  readonly requests: SearchRequest[] = [];
  respond: FakeResponder;
  closed = false;

  constructor(respond: FakeResponder = firstLegalMove) {
    this.respond = respond;
  }

  async search(req: SearchRequest, options: SearchOptions = {}): Promise<SearchResult> {
    options.signal?.throwIfAborted();
    if (this.closed) throw new Error('The chess engine was shut down');
    this.requests.push(req);
    return this.respond(req);
  }

  chooseMove(fen: string, level: number, options: ChooseMoveOptions = {}): Promise<string | null> {
    return chooseMoveWith(this, fen, level, options, () => 0);
  }

  async close(): Promise<void> {
    this.closed = true;
  }
}
