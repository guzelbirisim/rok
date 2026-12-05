import type { I18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import {
  type CaptureSnapshot,
  captureTimeline,
  otherSide,
  type Side,
  TRAY_ORDER,
  type TrayCounts,
  type TrayEvent,
  type TrayPiece,
} from '@rok/rules';
import { useId, useMemo, useState } from 'react';
import { pieceCount } from './Pocket';
import { type PieceFlight, usePieceMotion } from './pieceFlight';
import type { PieceKey } from './pieces';

/** One player's captured pieces, ready for a `CaptureRail`. */
export interface TrayView {
  /** Marks the tray in the page so pieces can fly to and from it. */
  id: string;
  /** Color of the pieces in the tray: the opponent's. */
  color: Side;
  counts: TrayCounts;
  /** This player's material lead on the board, 0 when they don't lead. */
  lead: number;
  /** The piece type that just flew in: its newest icon pops in as the flight lands. */
  pop: TrayPiece | null;
  /** The game's most recent capture is this player's: its newest icon of this type stays highlighted until the next capture. */
  latest: TrayPiece | null;
}

export type TrayIds = Record<Side, string>;
export type Trays = Record<Side, TrayView>;

/** The two rails around a board: the far side's (`top`, by the opponent) and the near side's (`bottom`, by the viewer). */
export interface Rails {
  top: TrayView;
  bottom: TrayView;
}

/** The rails for a board drawn with `bottom` at the bottom. */
export function railsFor(trays: Trays, bottom: Side): Rails {
  return { top: trays[otherSide(bottom)], bottom: trays[bottom] };
}

/** "Took 2 pawns and 1 knight, up 3", for screen readers. */
export function trayLabel(i18n: I18n, counts: TrayCounts, lead: number): string {
  const parts = TRAY_ORDER.filter((p) => counts[p] > 0).map((p) => pieceCount(i18n, p, counts[p]));
  if (parts.length === 0) return i18n._(msg`Nothing taken`);
  const pieces = new Intl.ListFormat(i18n.locale).format(parts);
  return lead > 0 ? i18n._(msg`Took ${pieces}, up ${lead}`) : i18n._(msg`Took ${pieces}`);
}

type Capture = Extract<TrayEvent, { kind: 'capture' }>;
const isCapture = (e: TrayEvent): e is Capture => e.kind === 'capture';

/** The newest capture in the first `plies` moves, which stays highlighted on its rail until the next one; null before any. */
export function latestCapture(timeline: readonly CaptureSnapshot[], plies: number): Capture | null {
  for (let i = Math.min(plies, timeline.length - 1); i > 0; i--) {
    const capture = timeline[i]?.events.findLast(isCapture);
    if (capture) return capture;
  }
  return null;
}

/**
 * Both trays at one point of the game; `events` are the move that just arrived live (its captures pop in),
 * `latest` the newest capture so far (`latestCapture`).
 */
export function traysAt(snapshot: CaptureSnapshot, ids: TrayIds, events: readonly TrayEvent[], latest: Capture | null): Trays {
  const tray = (side: Side): TrayView => ({
    id: ids[side],
    color: otherSide(side),
    counts: snapshot.trays[side],
    lead: Math.max(0, side === 'white' ? snapshot.lead : -snapshot.lead),
    pop: events.find((e) => e.kind === 'capture' && e.by === side)?.piece ?? null,
    // A promotion may have taken that piece back out of the tray since.
    latest: latest?.by === side && snapshot.trays[side][latest.piece] > 0 ? latest.piece : null,
  });
  return { white: tray('white'), black: tray('black') };
}

const pieceKey = (side: Side, piece: TrayPiece): PieceKey =>
  `${side === 'white' ? 'w' : 'b'}${piece.toUpperCase() as Uppercase<TrayPiece>}`;

/**
 * Flights for a move that arrived live: a taken piece flies from its square into the capturer's tray;
 * a piece won back by promotion flies from the opponent's tray onto the promotion square while the pawn fades.
 * `nonce` tells one live move from the next.
 */
export function flightsFor(events: readonly TrayEvent[], ids: TrayIds, nonce: number): PieceFlight[] {
  return events.map((e, i) => {
    const id = `${nonce}-${i}`;
    if (e.kind === 'capture') {
      return {
        id,
        piece: pieceKey(otherSide(e.by), e.piece),
        direction: 'out',
        square: e.square,
        target: () => trayIcon(ids[e.by], e.piece),
      };
    }
    return {
      id,
      piece: pieceKey(e.side, e.piece),
      direction: 'in',
      square: e.square,
      target: () => trayIcon(ids[otherSide(e.side)], e.piece),
      replaces: { piece: pieceKey(e.side, 'p'), from: e.from },
    };
  });
}

/** The newest icon of `piece` in a tray, or the tray itself when it has none (the piece just left it). */
function trayIcon(trayId: string, piece: TrayPiece): Element | null {
  const tray = document.querySelector(`[data-capture-tray="${trayId}"]`);
  const icons = tray?.querySelectorAll(`[data-tray-piece="${piece}"] [data-tray-icon]`);
  return icons?.[icons.length - 1] ?? tray ?? null;
}

/** What a board shows: how many moves in, whether that is the live position, and which game it is. */
export interface Shown {
  plies: number;
  /** The latest position, not a step back through history. */
  live: boolean;
  /** Which game the moves belong to (a simul board); another one is a jump, never a move. */
  source: string;
}

/** What the tray hook remembers between renders to tell a live move from a load or a jump. */
export interface LiveTrack extends Shown {
  /** Counts live moves, so each one's flights get fresh ids. */
  nonce: number;
  /** True when the latest change was exactly one more move of the same game while watching live. */
  arrived: boolean;
}

export function trackMoves(prev: LiveTrack | null, shown: Shown): LiveTrack {
  if (!prev) return { ...shown, nonce: 0, arrived: false };
  if (prev.plies === shown.plies && prev.live === shown.live && prev.source === shown.source) return prev;
  const arrived = prev.live && shown.live && prev.source === shown.source && shown.plies === prev.plies + 1;
  return { ...shown, nonce: arrived ? prev.nonce + 1 : prev.nonce, arrived };
}

export interface CaptureTrayOptions {
  /** The move being looked at when stepping through history (-1 = the start); null or absent = live. */
  shownPly?: number | null;
  /** Which game the moves belong to, when one board shows several in turn (simul). */
  source?: string;
}

/**
 * Capture trays for a board, replayed from its moves (UCI, optimistic move included), plus the flights
 * for a move that just arrived live. Stepping through history, the trays follow the shown move and nothing flies.
 */
export function useCaptureTrays(
  initialFen: string,
  moves: readonly string[],
  { shownPly = null, source = '' }: CaptureTrayOptions = {},
): { trays: Trays; flights: PieceFlight[] } {
  const base = useId();
  const key = moves.join(' ');
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` is `moves` by value; the array is new on every server view
  const timeline = useMemo(() => captureTimeline(initialFen, moves), [initialFen, key]);
  const live = shownPly === null;
  const plies = live ? moves.length : shownPly + 1;
  const [track, setTrack] = useState(() => trackMoves(null, { plies, live, source }));
  const next = trackMoves(track, { plies, live, source });
  if (next !== track) setTrack(next);
  const motion = usePieceMotion();

  return useMemo(() => {
    const ids: TrayIds = { white: `${base}w`, black: `${base}b` };
    const snapshot = timeline[plies] ?? (timeline[timeline.length - 1] as CaptureSnapshot);
    const events = motion && next.arrived ? snapshot.events : [];
    const trays = traysAt(snapshot, ids, events, latestCapture(timeline, plies));
    return { trays, flights: flightsFor(events, ids, next.nonce) };
  }, [base, timeline, plies, motion, next.arrived, next.nonce]);
}
