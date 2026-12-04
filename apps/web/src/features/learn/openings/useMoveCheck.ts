import { useCallback, useEffect, useRef } from 'react';
import { getEngine } from '@/lib/engine/engine';
import { moveDrop } from './trainer';

/** Depth for checking an off-book move in the browser: quick, and plenty to spot a dropped piece. */
const DEPTH = 12;

/**
 * Asks the in-browser Stockfish how much win% a move gives away (spec: off-book moves get a Stockfish check).
 * Resolves null when the engine fails or a newer check replaced this one.
 */
export function useMoveCheck(): (fen: string, uci: string) => Promise<number | null> {
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  return useCallback(async (fen, uci) => {
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    try {
      const engine = getEngine();
      await engine.ready;
      const best = await engine.search({ fen, depth: DEPTH, signal: controller.signal });
      const after = await engine.search({ fen, moves: [uci], depth: DEPTH, signal: controller.signal });
      const [top, reply] = [best.lines[0], after.lines[0]];
      if (!top) return null;
      // No reply line means the move ended the game (mate or stalemate); treat it as no loss.
      return reply ? moveDrop(fen, top.score, reply.score) : 0;
    } catch {
      // Aborted by a newer check, or the engine failed to load: the trainer just skips the verdict.
      return null;
    }
  }, []);
}
