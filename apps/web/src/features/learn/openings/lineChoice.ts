import type { LinePreview } from '@rok/shared';

/** "1.e4 e5 2.Nf3" from SAN moves played from the start. */
export function linePgn(sans: readonly string[]): string {
  return sans.map((san, i) => (i % 2 === 0 ? `${i / 2 + 1}.${san}` : san)).join(' ');
}

export interface ChosenLine {
  moves: string[];
  sans: string[];
  /** Own moves, one review card each. */
  positions: number;
  /** Ply where Stockfish's move replaced the player's (the line ends there), or null. */
  cut: number | null;
  source: string;
}

/**
 * The line to save after the player answered Stockfish's warnings: the first warning where they took
 * Stockfish's move replaces their move and ends the line, since the moves after it no longer fit.
 */
export function applyChoices(preview: LinePreview, useBest: Readonly<Record<number, boolean>>): ChosenLine {
  const own = preview.color === 'white' ? 0 : 1;
  const switched = preview.warnings.filter((w) => useBest[w.ply]).sort((a, b) => a.ply - b.ply)[0];
  const moves = switched ? [...preview.moves.slice(0, switched.ply), switched.best.uci] : [...preview.moves];
  const sans = switched ? [...preview.sans.slice(0, switched.ply), switched.best.san] : [...preview.sans];
  return {
    moves,
    sans,
    positions: moves.filter((_, ply) => ply % 2 === own).length,
    cut: switched?.ply ?? null,
    source: preview.source,
  };
}
