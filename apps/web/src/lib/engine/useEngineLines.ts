import type { EngineLine } from '@rok/rules';
import { useEffect, useState } from 'react';
import { isAbortError } from './engine';
import { useEngine } from './useEngine';

export interface EngineLinesOptions {
  /** Lines to show (MultiPV). */
  multipv?: number;
  depth?: number;
  /** Time cap per position, so slow phones still finish. */
  movetime?: number;
}

export interface EngineLines {
  /** Best line first; scores are from the side to move. Empty until the first line arrives. */
  lines: readonly EngineLine[];
  status: 'loading' | 'thinking' | 'done' | 'error';
  error: string | null;
  retry: () => void;
}

interface Run {
  fen: string | null;
  lines: EngineLine[];
  done: boolean;
  error: string | null;
}

/**
 * The engine's best lines for one position, updated as it searches deeper. A new `fen` cancels
 * the old search. Shares the app-wide engine, so it waits for anything already queued on it.
 */
export function useEngineLines(fen: string | null, { multipv = 2, depth = 18, movetime = 5000 }: EngineLinesOptions = {}): EngineLines {
  const { engine, status, error: engineError, retry } = useEngine();
  const [run, setRun] = useState<Run>({ fen: null, lines: [], done: false, error: null });

  useEffect(() => {
    if (!fen || status !== 'ready') return;
    const ctrl = new AbortController();
    setRun({ fen, lines: [], done: false, error: null });
    engine
      .search({ fen, multipv, depth, movetime, signal: ctrl.signal, onLines: (lines) => setRun({ fen, lines, done: false, error: null }) })
      .then(
        (result) => setRun({ fen, lines: result.lines, done: true, error: null }),
        (err: unknown) => {
          if (!isAbortError(err)) setRun({ fen, lines: [], done: true, error: err instanceof Error ? err.message : String(err) });
        },
      );
    return () => ctrl.abort();
  }, [engine, status, fen, multipv, depth, movetime]);

  // Lines from the previous position are never shown for the new one.
  const current = run.fen === fen ? run : { lines: [], done: false, error: null };
  const error = status === 'error' ? engineError : current.error;
  return {
    lines: current.lines,
    status: error ? 'error' : status === 'loading' ? 'loading' : current.done ? 'done' : 'thinking',
    error,
    retry,
  };
}
