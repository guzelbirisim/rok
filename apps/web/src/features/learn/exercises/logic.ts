import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { GuessResult, ThreatOption } from '@rok/shared';
import { Chess } from 'chess.js';

/** SAN moves as numbered chips: ["1.e4", "e5", "2.Nf3", …]. */
export function moveChips(moves: readonly string[]): string[] {
  return moves.map((san, ply) => (ply % 2 === 0 ? `${ply / 2 + 1}.${san}` : san));
}

/** The position before `ply` of a game given in SAN, and the move that led to it. */
export function positionAt(moves: readonly string[], ply: number): { fen: string; last: { from: string; to: string } | null } {
  const chess = new Chess();
  let last: { from: string; to: string } | null = null;
  for (const san of moves.slice(0, ply)) {
    const m = chess.move(san);
    last = { from: m.from, to: m.to };
  }
  return { fen: chess.fen(), last };
}

/** SAN for a UCI move in a position, or the UCI itself when it doesn't fit. */
export function sanOf(fen: string, uci: string): string {
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
  } catch {
    return uci;
  }
}

/** "Exactly what Morphy played", "Close: Morphy played Qxf3", "Not quite: the game went Qxf3". */
export function guessCaption(result: GuessResult, played: string, hero: string | null, hasNote: boolean): MessageDescriptor {
  switch (result.label) {
    case 'exact':
      return hero && hasNote ? msg`Exactly what ${hero} played` : msg`Matched`;
    case 'just-as-good':
      return hero ? msg`Just as good. ${hero} played ${played}` : msg`Just as good. The game went ${played}`;
    case 'close':
      return hero ? msg`Close: ${hero} played ${played}` : msg`Close: the game went ${played}`;
    case 'miss':
      return hero ? msg`Not quite: ${hero} played ${played}` : msg`Not quite: the game went ${played}`;
  }
}

/** Threat finder: done once every threat is found; right only if no distractor was picked along the way. */
export function threatProgress(
  options: readonly ThreatOption[],
  picked: ReadonlySet<number>,
): { found: number; total: number; done: boolean; clean: boolean } {
  const total = options.filter((o) => o.threat).length;
  let found = 0;
  let clean = true;
  for (const i of picked) {
    if (options[i]?.threat) found++;
    else clean = false;
  }
  return { found, total, done: found === total, clean };
}

/**
 * "Play it from both sides" passes when the eval, from the player's side, stays within `maxDrop`
 * centipawns of where it started.
 */
export function playHeld(startCp: number, endCp: number, maxDrop: number): boolean {
  return endCp >= startCp - maxDrop;
}

/**
 * The phone board reserve after a render left `overflow` px of page below the window. Board8 is
 * min(column width, viewport - reserve) wide, so on a narrow phone the board is often limited by its width
 * and a slightly bigger reserve doesn't shrink it at all. Growing by the overflow one render at a time then
 * took dozens of nested renders, which React stops with "Maximum update depth exceeded". Instead the reserve
 * jumps straight to the one that makes the measured `board` `overflow` px smaller. It never shrinks, keeps the
 * board at least `minBoard` px, and stops when the last grow (`tried`, the overflow it removed) didn't help:
 * then what overflows isn't the board.
 */
export function growReserve(
  reserve: number,
  {
    overflow,
    viewport,
    board,
    tried,
    minBoard,
  }: { overflow: number; viewport: number; board: number | undefined; tried: number | null; minBoard: number },
): number {
  if (overflow < 1 || (tried !== null && overflow >= tried)) return reserve;
  const target = board === undefined ? reserve + overflow : viewport - board + overflow;
  return Math.max(reserve, Math.min(Math.ceil(target), viewport - minBoard));
}

/** A phone reserve measured for one screen, with or without the phone tab bar on the page. */
export interface ReserveFit {
  screen: unknown;
  chromeHidden: boolean;
  reserve: number;
}

/**
 * The reserve to use now: the stored one while the screen and the shell chrome are those it was measured
 * with, else `initial`. Game screens hide the phone tab bar in an effect that runs after the first
 * measurement, so a reserve measured with the bar showing left the board far too small once it went away.
 */
export function storedReserve(fit: ReserveFit, screen: unknown, chromeHidden: boolean, initial: number): number {
  return fit.screen === screen && fit.chromeHidden === chromeHidden ? fit.reserve : initial;
}
