import { describe, expect, it } from 'vitest';
import { captureTimeline, materialLead, type TrayCounts } from './captures';
import { parsePgn, replayMoves, START_FEN } from './standard';

const tray = (counts: Partial<TrayCounts>): TrayCounts => ({ p: 0, n: 0, b: 0, r: 0, q: 0, ...counts });
const last = <T>(list: readonly T[]): T => list[list.length - 1] as T;

describe('captureTimeline', () => {
  it('starts with empty trays and an even board', () => {
    const [start] = captureTimeline(START_FEN, []);
    expect(start).toEqual({ trays: { white: tray({}), black: tray({}) }, lead: 0, events: [] });
  });

  it("puts a taken piece in the capturer's tray and reports where it stood", () => {
    // 1. e4 d5 2. exd5 Qxd5
    const timeline = captureTimeline(START_FEN, ['e2e4', 'd7d5', 'e4d5', 'd8d5']);
    expect(timeline[3]?.events).toEqual([{ kind: 'capture', by: 'white', piece: 'p', square: 'd5' }]);
    expect(timeline[3]?.lead).toBe(1);
    expect(last(timeline).trays).toEqual({ white: tray({ p: 1 }), black: tray({ p: 1 }) });
    expect(last(timeline).lead).toBe(0);
    expect(timeline[1]?.events).toEqual([]);
  });

  it('takes en passant from the square beside the landing square', () => {
    // 1. e4 a6 2. e5 d5 3. exd6
    const timeline = captureTimeline(START_FEN, ['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6']);
    expect(last(timeline).events).toEqual([{ kind: 'capture', by: 'white', piece: 'p', square: 'd5' }]);
    expect(last(timeline).trays.white).toEqual(tray({ p: 1 }));
    expect(last(timeline).lead).toBe(1);
  });

  it('gives a promoting side its taken queen back from the opposing tray', () => {
    // Black has already taken a white queen; White promotes on e8.
    const fen = '7k/4P3/8/8/8/8/8/K7 w - - 0 1';
    const plain = captureTimeline(fen, ['e7e8q']);
    expect(last(plain).events).toEqual([]);
    expect(last(plain).lead).toBe(9);

    // Same promotion after Black took the white queen on d1.
    const withSpare = captureTimeline('7k/4P3/8/8/8/8/8/K2Q2q1 b - - 0 1', ['g1d1', 'a1a2', 'h8g8', 'e7e8q']);
    expect(withSpare[1]?.trays.black).toEqual(tray({ q: 1 }));
    expect(last(withSpare).events).toEqual([{ kind: 'return', side: 'white', piece: 'q', square: 'e8', from: 'e7' }]);
    expect(last(withSpare).trays.black).toEqual(tray({}));
    // Black's queen still stands on d1: the material is even again.
    expect(last(withSpare).lead).toBe(0);
  });

  it('matches the promoted type: an underpromotion takes back a knight, never the queen', () => {
    // Black has taken a white queen and a white knight; White promotes to a knight, then to a rook.
    const fen = '2r4k/1P2P3/8/8/8/8/8/K7 w - - 0 1';
    const timeline = captureTimeline(fen, ['e7e8n']);
    expect(last(timeline).events).toEqual([]);

    const start = '2r4k/1P2P3/8/8/8/8/8/K1QN3q b - - 0 1';
    const moves = ['h1d1', 'a1a2', 'd1c1', 'e7e8n', 'h8g8', 'b7c8r'];
    const played = captureTimeline(start, moves);
    expect(played[3]?.trays.black).toEqual(tray({ n: 1, q: 1 }));
    expect(played[4]?.events).toEqual([{ kind: 'return', side: 'white', piece: 'n', square: 'e8', from: 'e7' }]);
    expect(played[4]?.trays.black).toEqual(tray({ q: 1 }));
    // A capture that promotes: the rook goes to White's tray, and there is no white rook to take back.
    expect(last(played).events).toEqual([{ kind: 'capture', by: 'white', piece: 'r', square: 'c8' }]);
    expect(last(played).trays).toEqual({ white: tray({ r: 1 }), black: tray({ q: 1 }) });
  });

  it('moves the rook when castling, so a later capture on its new square takes a rook', () => {
    // White castles, the bishop comes round to h3, the king steps aside and the bishop takes the rook on f1.
    const timeline = captureTimeline('2b1k3/8/8/8/8/8/8/4K2R w K - 0 1', ['e1g1', 'c8h3', 'g1h1', 'h3f1']);
    expect(timeline[3]?.events).toEqual([]);
    expect(last(timeline).events).toEqual([{ kind: 'capture', by: 'black', piece: 'r', square: 'f1' }]);
  });

  it('keeps board plus taken pieces equal to a full set through a long game', () => {
    // Morphy vs the Duke and Count, Paris 1858: lots of trades, no promotions.
    const { moves } = parsePgn(
      '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0',
    );
    const timeline = captureTimeline(START_FEN, moves);
    const { steps } = replayMoves(START_FEN, moves);
    const full: TrayCounts = { p: 8, n: 2, b: 2, r: 2, q: 1 };
    steps.forEach((step, i) => {
      const snapshot = timeline[i + 1];
      expect(snapshot?.lead).toBe(materialLead(step.fen));
      for (const [side, letterCase] of [
        ['white', (s: string) => s.toUpperCase()],
        ['black', (s: string) => s],
      ] as const) {
        const takenBy = side === 'white' ? 'black' : 'white';
        for (const type of ['p', 'n', 'b', 'r', 'q'] as const) {
          const onBoard = [...(step.fen.split(' ')[0] ?? '')].filter((c) => c === letterCase(type)).length;
          expect(onBoard + (snapshot?.trays[takenBy][type] ?? 0)).toBe(full[type]);
        }
      }
    });
    expect(last(timeline).trays).toEqual({ white: tray({ p: 3, n: 1, b: 1, r: 1 }), black: tray({ p: 1, n: 2, b: 1, r: 1, q: 1 }) });
    expect(last(timeline).lead).toBe(materialLead(last(steps).fen));
  });
});

describe('materialLead', () => {
  it('counts White minus Black and ignores kings', () => {
    expect(materialLead(START_FEN)).toBe(0);
    expect(materialLead('4k3/8/8/8/8/8/8/R3K3 w - - 0 1')).toBe(5);
    expect(materialLead('q3k3/8/8/8/8/8/8/4KN2 w - - 0 1')).toBe(-6);
  });
});
