import { describe, expect, it } from 'vitest';
import { boardSizeFor, COMPACT_INFO_MIN, heightLeft, MIN_BOARD } from './frameLayout';

describe('boardSizeFor', () => {
  it('uses the short side of the box', () => {
    expect(boardSizeFor(360, 500, false)).toBe(360);
    expect(boardSizeFor(900, 480.6, false)).toBe(480);
  });

  it('leaves room for the info column in picture-in-picture', () => {
    expect(boardSizeFor(400, 225, true)).toBe(225);
    expect(boardSizeFor(300, 225, true)).toBe(300 - COMPACT_INFO_MIN);
  });

  it('never goes below a usable board', () => {
    expect(boardSizeFor(90, 60, false)).toBe(MIN_BOARD);
    expect(boardSizeFor(0, 0, true)).toBe(MIN_BOARD);
  });
});

describe('heightLeft', () => {
  it('subtracts every stacked row and its gap', () => {
    expect(heightLeft(600, [56, 56, 40], 8)).toBe(600 - 152 - 24);
  });

  it('is the whole column without rows', () => {
    expect(heightLeft(500, [], 8)).toBe(500);
  });
});
