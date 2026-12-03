import { useCallback, useEffect, useState } from 'react';
import { type Engine, getEngine } from './engine';

export type EngineStatus = 'loading' | 'ready' | 'error';

export interface EngineHandle {
  engine: Engine;
  status: EngineStatus;
  error: string | null;
  /** Starts a fresh engine after a load failure. */
  retry(): void;
}

/** The shared Stockfish engine, created on first use and kept for the rest of the session. */
export function useEngine(): EngineHandle {
  const [engine, setEngine] = useState(getEngine);
  const [state, setState] = useState<{ status: EngineStatus; error: string | null }>({ status: 'loading', error: null });

  useEffect(() => {
    let active = true;
    setState({ status: 'loading', error: null });
    engine.ready.then(
      () => active && setState({ status: 'ready', error: null }),
      (err: unknown) => active && setState({ status: 'error', error: err instanceof Error ? err.message : String(err) }),
    );
    return () => {
      active = false;
    };
  }, [engine]);

  const retry = useCallback(() => setEngine(getEngine()), []);
  return { engine, ...state, retry };
}
