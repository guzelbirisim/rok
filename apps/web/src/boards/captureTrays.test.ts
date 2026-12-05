import { captureTimeline, START_FEN, type TrayCounts } from '@rok/rules';
import { describe, expect, it } from 'vitest';
import { english, i18nIn } from '@/lib/i18n/testing';
import { flightsFor, type LiveTrack, latestCapture, type Shown, trackMoves, trayLabel, traysAt } from './captureTrays';

const ids = { white: 'w', black: 'b' };
const counts = (c: Partial<TrayCounts>): TrayCounts => ({ p: 0, n: 0, b: 0, r: 0, q: 0, ...c });
const shown = (plies: number, live = true, source = ''): Shown => ({ plies, live, source });

describe('trayLabel', () => {
  it('names the pieces from pawns up and adds the lead', () => {
    expect(trayLabel(english, counts({ p: 2, n: 1 }), 3)).toBe('Took 2 pawns and 1 knight, up 3');
    expect(trayLabel(english, counts({ q: 1, r: 2 }), 0)).toBe('Took 2 rooks and 1 queen');
    expect(trayLabel(english, counts({}), 0)).toBe('Nothing taken');
  });

  it('speaks the player language', async () => {
    expect(trayLabel(await i18nIn('tr'), counts({ p: 2, n: 1 }), 3)).toBe('2 piyon ve 1 at aldı, 3 önde');
  });
});

describe('traysAt', () => {
  // 1. e4 d5 2. exd5: White is a pawn up.
  const timeline = captureTimeline(START_FEN, ['e2e4', 'd7d5', 'e4d5']);
  const snapshot = timeline[3]!;

  it("fills each side's tray with the opponent's pieces and gives the lead to the side ahead", () => {
    const trays = traysAt(snapshot, ids, [], null);
    expect(trays.white).toEqual({ id: 'w', color: 'black', counts: counts({ p: 1 }), lead: 1, pop: null, latest: null });
    expect(trays.black).toEqual({ id: 'b', color: 'white', counts: counts({}), lead: 0, pop: null, latest: null });
  });

  it("pops the piece that just flew into the capturer's tray only", () => {
    const trays = traysAt(snapshot, ids, snapshot.events, null);
    expect(trays.white.pop).toBe('p');
    expect(trays.black.pop).toBeNull();
  });

  it("highlights the newest capture on the capturer's rail only", () => {
    const trays = traysAt(snapshot, ids, [], latestCapture(timeline, 3));
    expect(trays.white.latest).toBe('p');
    expect(trays.black.latest).toBeNull();
  });
});

describe('latestCapture', () => {
  // 1. e4 d5 2. exd5 Qxd5 3. Nc3: the queen's capture stays the newest through the knight move.
  const timeline = captureTimeline(START_FEN, ['e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3']);

  it('keeps the newest capture until the next one, at any shown move', () => {
    expect(latestCapture(timeline, 2)).toBeNull();
    expect(latestCapture(timeline, 3)).toMatchObject({ by: 'white', piece: 'p', square: 'd5' });
    expect(latestCapture(timeline, 5)).toMatchObject({ by: 'black', piece: 'p', square: 'd5' });
  });
});

describe('flightsFor', () => {
  it("sends a taken piece from its square to the capturer's tray", () => {
    const [flight] = flightsFor([{ kind: 'capture', by: 'black', piece: 'n', square: 'f3' }], ids, 7);
    expect(flight).toMatchObject({ id: '7-0', piece: 'wN', direction: 'out', square: 'f3' });
    expect(flight?.replaces).toBeUndefined();
  });

  it("brings a won-back piece in from the opponent's tray while the pawn fades", () => {
    const flights = flightsFor(
      [
        { kind: 'capture', by: 'white', piece: 'r', square: 'h8' },
        { kind: 'return', side: 'white', piece: 'q', square: 'h8', from: 'g7' },
      ],
      ids,
      3,
    );
    expect(flights.map((f) => [f.id, f.piece, f.direction])).toEqual([
      ['3-0', 'bR', 'out'],
      ['3-1', 'wQ', 'in'],
    ]);
    expect(flights[1]?.replaces).toEqual({ piece: 'wP', from: 'g7' });
  });
});

describe('trackMoves', () => {
  const start = trackMoves(null, shown(10));

  it('never counts the first look at a game as a move', () => {
    expect(start).toEqual({ plies: 10, live: true, source: '', nonce: 0, arrived: false });
  });

  it('counts exactly one more move while watching live, with a fresh nonce each time', () => {
    const one = trackMoves(start, shown(11));
    expect(one).toMatchObject({ arrived: true, nonce: 1 });
    expect(trackMoves(one, shown(12))).toMatchObject({ arrived: true, nonce: 2 });
  });

  it('keeps the same track while nothing changes, so a move plays once', () => {
    const one = trackMoves(start, shown(11));
    expect(trackMoves(one, shown(11))).toBe(one);
  });

  it('ignores jumps, takebacks, history steps and switching games', () => {
    const cases: [LiveTrack, Shown][] = [
      [start, shown(12)],
      [start, shown(9)],
      [trackMoves(start, shown(5, false)), shown(6, false)],
      [trackMoves(start, shown(9, false)), shown(10)],
      [start, shown(11, true, 'board-2')],
    ];
    for (const [prev, next] of cases) expect(trackMoves(prev, next).arrived).toBe(false);
  });
});
