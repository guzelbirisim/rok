import { describe, expect, it } from 'vitest';
import {
  createSearchCollector,
  type EngineLine,
  goCommand,
  parseBestMove,
  parseInfo,
  positionCommand,
  scoreValue,
  searchCommands,
} from './uci';

describe('parseInfo', () => {
  it('reads depth, multipv, score and pv', () => {
    const info = parseInfo(
      'info depth 14 seldepth 20 multipv 2 score cp -35 nodes 120345 nps 900000 hashfull 12 tbhits 0 time 133 pv e7e5 g1f3 b8c6',
    );
    expect(info).toEqual({ depth: 14, multipv: 2, score: { cp: -35 }, pv: ['e7e5', 'g1f3', 'b8c6'], nodes: 120345 });
  });

  it('reads mate scores', () => {
    expect(parseInfo('info depth 5 score mate -2 pv h7h8 g6g7')?.score).toEqual({ mate: -2 });
    expect(parseInfo('info depth 0 score mate 0')).toMatchObject({ depth: 0, score: { mate: 0 }, pv: [] });
  });

  it('defaults multipv to 1', () => {
    expect(parseInfo('info depth 1 score cp 10 pv e2e4')?.multipv).toBe(1);
  });

  it('skips lines without a final score', () => {
    expect(parseInfo('info string NNUE evaluation using nn-61e7af4bb97d.nnue')).toBeNull();
    expect(parseInfo('info depth 10 currmove e2e4 currmovenumber 1')).toBeNull();
    expect(parseInfo('info depth 10 score cp 30 lowerbound nodes 5 pv e2e4')).toBeNull();
    expect(parseInfo('info depth 10 score wdl 1 2 3 pv e2e4')).toBeNull();
    expect(parseInfo('readyok')).toBeNull();
  });
});

describe('parseBestMove', () => {
  it('reads the move and handles no legal moves', () => {
    expect(parseBestMove('bestmove e7e8q ponder a2a3')).toBe('e7e8q');
    expect(parseBestMove('bestmove (none)')).toBeNull();
    expect(parseBestMove('info depth 1')).toBeUndefined();
  });
});

describe('commands', () => {
  it('builds position and go commands', () => {
    expect(positionCommand('8/8/8/8/8/8/8/K6k w - - 0 1')).toBe('position fen 8/8/8/8/8/8/8/K6k w - - 0 1');
    expect(positionCommand('startfen', ['e2e4', 'e7e5'])).toBe('position fen startfen moves e2e4 e7e5');
    expect(goCommand({ depth: 8, movetime: 400 })).toBe('go depth 8 movetime 400');
    expect(goCommand({ nodes: 1000 })).toBe('go nodes 1000');
    expect(goCommand({})).toBe('go depth 12');
  });

  it('only re-sends options that changed', () => {
    const current = new Map<string, string>();
    expect(searchCommands({ fen: 'f', multipv: 3, skill: 5, depth: 4 }, current)).toEqual([
      'setoption name MultiPV value 3',
      'setoption name Skill Level value 5',
      'position fen f',
      'go depth 4',
    ]);
    expect(searchCommands({ fen: 'f', multipv: 3, depth: 4 }, current)).toEqual([
      'setoption name Skill Level value 20',
      'position fen f',
      'go depth 4',
    ]);
    expect(searchCommands({ fen: 'f', multipv: 3, depth: 4 }, current)).toEqual(['position fen f', 'go depth 4']);
  });
});

describe('createSearchCollector', () => {
  it('keeps the latest line per slot and finishes on bestmove', () => {
    const c = createSearchCollector();
    expect(c.push('info depth 1 multipv 1 score cp 10 pv e2e4')).toBeUndefined();
    c.push('info depth 1 multipv 2 score cp 5 pv d2d4');
    c.push('info depth 2 multipv 1 score cp 20 pv g1f3 g8f6');
    c.push('info depth 3 currmove e2e4 currmovenumber 1');
    const result = c.push('bestmove g1f3 ponder g8f6');
    expect(result?.bestmove).toBe('g1f3');
    expect(result?.lines.map((l) => [l.multipv, l.depth, l.pv[0]])).toEqual([
      [1, 2, 'g1f3'],
      [2, 1, 'd2d4'],
    ]);
  });

  it('reports every MultiPV line, best first, as each one changes', () => {
    const seen: string[][] = [];
    const c = createSearchCollector((lines) => seen.push(lines.map((l) => `${l.multipv}:${l.depth}:${l.pv[0]}`)));
    c.push('info depth 1 multipv 1 score cp 10 pv e2e4');
    c.push('info depth 1 multipv 2 score cp 5 pv d2d4');
    c.push('info depth 2 multipv 1 score cp 20 pv g1f3 g8f6');
    c.push('info depth 2 multipv 2 score cp 30 lowerbound pv c2c4');
    c.push('info depth 2 seldepth 3 multipv 2 score cp 15 pv c2c4');
    c.push('info depth 0 score mate 0');
    expect(seen).toEqual([['1:1:e2e4'], ['1:1:e2e4', '2:1:d2d4'], ['1:2:g1f3', '2:1:d2d4'], ['1:2:g1f3', '2:2:c2c4']]);
  });

  it('hands out a fresh list each time', () => {
    const seen: EngineLine[][] = [];
    const c = createSearchCollector((lines) => seen.push(lines));
    c.push('info depth 1 multipv 1 score cp 10 pv e2e4');
    c.push('info depth 2 multipv 1 score cp 12 pv d2d4');
    expect(seen[0]?.[0]?.pv).toEqual(['e2e4']);
    expect(seen[0]).not.toBe(seen[1]);
  });

  it('ends a search with no legal moves without lines', () => {
    const c = createSearchCollector();
    c.push('info depth 0 score mate 0');
    expect(c.push('bestmove (none)')).toEqual({ bestmove: null, lines: [] });
  });
});

describe('scoreValue', () => {
  it('ranks mates beyond material, sooner mates first', () => {
    const order = [{ mate: 1 }, { mate: 5 }, { cp: 900 }, { cp: -900 }, { mate: -5 }, { mate: -1 }, { mate: 0 }].map(scoreValue);
    expect(order).toEqual([...order].sort((a, b) => b - a));
  });
});
