import { describe, expect, it } from 'vitest';
import { START_FEN } from '../standard';
import { gamePhases } from './phases';

const DEVELOPED = 'r4rk1/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R4RK1 w - - 0 10';
const FEW_LEFT = '3r2k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 40';

describe('gamePhases', () => {
  it('leaves the opening once a side has developed and ends with few pieces', () => {
    expect(gamePhases([START_FEN, DEVELOPED, FEW_LEFT])).toEqual(['opening', 'middle', 'ending']);
  });

  it('never goes back, and may start late', () => {
    expect(gamePhases([DEVELOPED, START_FEN])).toEqual(['middle', 'middle']);
    expect(gamePhases([FEW_LEFT])).toEqual(['ending']);
  });
});
