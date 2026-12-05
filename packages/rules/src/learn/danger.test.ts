import { describe, expect, it } from 'vitest';
import { checkingMoves, dangerChecks, flipTurn, piecesAtRisk, threatCheck } from './danger';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('flipTurn', () => {
  it('hands the move to the other side and drops en passant', () => {
    expect(flipTurn('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2')).toBe(
      'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2',
    );
  });
});

describe('danger checks', () => {
  it('finds nothing at the start', () => {
    const { checks, captures } = dangerChecks(START);
    expect(checks).toMatchObject({ ok: true, say: { kind: 'no-checks' } });
    expect(captures).toMatchObject({ ok: true, say: { kind: 'nothing-hangs' } });
  });

  it('warns about the opponent’s checks and lists your own', () => {
    // White's queen on h5 can check on f7; Black has no check.
    const fen = 'rnbqkbnr/pppp1ppp/8/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 0 3';
    const { mine, theirs } = checkingMoves(fen);
    expect(mine.map((m) => m.san)).toContain('Qxf7+');
    expect(theirs.length).toBe(0);
    // After f3 the king's diagonal is open: Black could check with Qh4+.
    const pinned = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5P2/PPPP2PP/RNBQKBNR w KQkq - 0 3';
    const checks = dangerChecks(pinned).checks;
    expect(checks.ok).toBe(false);
    expect(checks.say).toEqual({ kind: 'checks', mine: [], theirs: ['Qh4+'] });
  });

  it('says so when you are in check', () => {
    const fen = 'rnb1kbnr/pppp1ppp/8/4p3/5P1q/8/PPPPP1PP/RNBQKBNR w KQkq - 1 3';
    const { checks, captures } = dangerChecks(fen);
    expect(checks.ok).toBe(false);
    expect(checks.say).toEqual({ kind: 'in-check' });
    expect(captures.say).toEqual({ kind: 'check-first' });
  });

  it('finds an undefended piece the opponent can take', () => {
    // Black to move: the knight on d5 hangs to the rook.
    const fen = '4k3/8/8/3n4/8/8/8/3RK3 b - - 0 1';
    expect(piecesAtRisk(fen)).toEqual([{ square: 'd5', piece: 'knight', move: 'd1d5', san: 'Rxd5', gain: 3 }]);
    expect(dangerChecks(fen).captures).toMatchObject({
      ok: false,
      say: { kind: 'can-be-taken', risks: [{ piece: 'knight', square: 'd5', san: 'Rxd5' }] },
      squares: ['d5'],
    });
  });

  it('ignores a fair trade', () => {
    // The knight on d5 is defended by a pawn, so Nxd5 exd5 wins nothing.
    expect(piecesAtRisk('4k3/8/4p3/3n4/8/4N3/8/4K3 b - - 0 1')).toEqual([]);
  });

  it('counts a piece attacked by something cheaper', () => {
    // Black's rook on e5 is defended, but the d4 pawn takes it: rook for pawn.
    const risks = piecesAtRisk('4k3/8/3p4/4r3/3P4/8/8/4K3 b - - 0 1');
    expect(risks.map((r) => [r.square, r.gain])).toEqual([['e5', 4]]);
  });
});

describe('threat check', () => {
  // White to move; Black's knight could jump to c2 and fork the king and rook.
  const fork = '4k3/8/8/8/3n4/8/8/R3K3 w - - 0 1';

  it('names a fork the opponent wants to play', () => {
    const item = threatCheck(fork, { cp: -50 }, { score: { cp: 350 }, best: 'd4c2' });
    expect(item.ok).toBe(false);
    expect(item.say).toMatchObject({ kind: 'threat', threat: { motif: 'fork', san: 'Nc2+' } });
    if (item.say.kind === 'threat' && item.say.threat.motif === 'fork')
      expect([item.say.threat.a, item.say.threat.b].sort()).toEqual(['king', 'rook']);
    expect(item.moves).toEqual(['d4c2']);
  });

  it('needs a gain of 150 centipawns', () => {
    expect(threatCheck(fork, { cp: 0 }, { score: { cp: 120 }, best: 'd4c2' }).ok).toBe(true);
  });

  it('flags a mate threat whatever the score', () => {
    // Any forced mate for the opponent counts, even from a won position.
    const item = threatCheck(fork, { cp: 900 }, { score: { mate: 1 }, best: 'd4c2' });
    expect(item.ok).toBe(false);
  });

  it('skips the search in check', () => {
    expect(threatCheck('4k3/8/8/8/8/5n2/8/R3K3 w - - 0 1', null, null)).toMatchObject({ ok: false });
  });
});
