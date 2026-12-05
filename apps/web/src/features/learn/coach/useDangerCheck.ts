import { useLingui } from '@lingui/react/macro';
import { type DangerItem, dangerChecks, detectMotifs, flipTurn, threatCheck, uciToMove } from '@rok/rules';
import { Chess } from 'chess.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Arrow } from '@/boards/Board8';
import { type Engine, isAbortError } from '@/lib/engine/engine';
import { motifText } from '../../review/explainText';

/** The threat search (spec, Coach checks): depth 10, with the opponent to move again. */
const THREAT_SEARCH = { depth: 10, movetime: 1500 };
const IDEA_SEARCH = { depth: 12, movetime: 1500 };

export interface DangerReport {
  checks: DangerItem;
  captures: DangerItem;
  /** Null while the engine looks. */
  threats: DangerItem | null;
}

export interface Idea {
  fen: string;
  uci: string;
  san: string;
  /** Why it's good, when a pattern explains it. */
  reason: string | null;
}

const TINTS = { checks: 'rgb(255 122 26 / 0.85)', danger: 'rgb(255 79 140 / 0.9)', idea: 'rgb(184 255 60 / 0.85)' };

/** Arrows and rings for the danger items that failed, plus the idea's arrow. */
export function dangerMarks(report: DangerReport | null, idea: Idea | null): { arrows: Arrow[]; circles: string[] } {
  const arrows: Arrow[] = [];
  const circles = new Set<string>();
  const add = (item: DangerItem | null, color: string) => {
    if (!item || item.ok) return;
    for (const m of item.moves) arrows.push({ startSquare: m.slice(0, 2), endSquare: m.slice(2, 4), color });
    for (const sq of item.squares) circles.add(sq);
  };
  add(report?.checks ?? null, TINTS.checks);
  add(report?.captures ?? null, TINTS.danger);
  add(report?.threats ?? null, TINTS.danger);
  if (idea) arrows.push({ startSquare: idea.uci.slice(0, 2), endSquare: idea.uci.slice(2, 4), color: TINTS.idea });
  return { arrows, circles: [...circles] };
}

/**
 * The danger check for the position the player is about to move in. Checks and captures are instant; threats
 * need two engine searches (the position, and the opponent moving twice), which a new position cancels.
 */
export function useDangerCheck(engine: Engine, fen: string, active: boolean): { report: DangerReport | null; error: string | null } {
  const quick = useMemo(() => (active ? dangerChecks(fen) : null), [active, fen]);
  const [threats, setThreats] = useState<{ fen: string; item: DangerItem } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    if (new Chess(fen).inCheck()) {
      setThreats({ fen, item: threatCheck(fen, null, null) });
      return;
    }
    const ctrl = new AbortController();
    (async () => {
      const now = await engine.search({ fen, ...THREAT_SEARCH, signal: ctrl.signal });
      const flipped = flipTurn(fen);
      const again = await engine.search({ fen: flipped, ...THREAT_SEARCH, signal: ctrl.signal });
      const nowScore = now.lines[0]?.score ?? null;
      const againScore = again.lines[0]?.score;
      setThreats({ fen, item: threatCheck(fen, nowScore, againScore ? { score: againScore, best: again.bestmove } : null) });
    })().catch((err: unknown) => {
      if (!isAbortError(err)) setError(err instanceof Error ? err.message : String(err));
    });
    return () => ctrl.abort();
  }, [engine, fen, active]);

  if (!quick) return { report: null, error };
  return { report: { ...quick, threats: threats?.fen === fen ? threats.item : null }, error };
}

/** "Idea" on request: the engine's move for this position and, if a pattern explains it, why. */
export function useIdea(engine: Engine, fen: string) {
  const { i18n } = useLingui();
  const [idea, setIdea] = useState<Idea | null>(null);
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);

  async function ask(): Promise<void> {
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy(true);
    try {
      const res = await engine.search({ fen, ...IDEA_SEARCH, signal: ctrl.signal });
      if (!res.bestmove) return;
      const san = new Chess(fen).move(uciToMove(res.bestmove)).san;
      const hit = detectMotifs(fen, res.bestmove)[0];
      setIdea({ fen, uci: res.bestmove, san, reason: hit ? motifText(i18n, hit) : null });
    } catch (err) {
      if (!isAbortError(err)) throw err;
    } finally {
      if (abort.current === ctrl) setBusy(false);
    }
  }

  return { idea: idea?.fen === fen ? idea : null, busy, ask };
}
