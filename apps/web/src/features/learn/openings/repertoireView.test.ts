import type { RepertoireLineView } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { groupLines, lineBadge } from './repertoireView';

const line = (id: string, color: 'white' | 'black', pgn: string, extra: Partial<RepertoireLineView> = {}): RepertoireLineView => ({
  id,
  color,
  name: id,
  versus: 'vs 1...e5',
  keyMove: '3.Bc4',
  pgn,
  moves: [],
  positions: 9,
  due: 0,
  learned: false,
  source: 'course:italian',
  ...extra,
});

describe('groupLines', () => {
  it('groups White by first move, then Black', () => {
    const groups = groupLines([
      line('qgd', 'black', '1.d4 d5'),
      line('italian', 'white', '1.e4 e5 2.Nf3'),
      line('london', 'white', '1.d4 d5 2.Bf4'),
      line('alapin', 'white', '1.e4 c5 2.c3'),
    ]);
    expect(groups.map((g) => [g.title, g.lines.map((l) => l.id)])).toEqual([
      ['As White: 1.e4', ['italian', 'alapin']],
      ['As White: 1.d4', ['london']],
      ['As Black', ['qgd']],
    ]);
  });
});

describe('lineBadge', () => {
  it('shows due reviews before learned', () => {
    expect(lineBadge(line('a', 'white', '1.e4', { due: 4, learned: true }))).toEqual({ text: '4 due', tint: 'orange' });
    expect(lineBadge(line('a', 'white', '1.e4', { learned: true }))).toEqual({ text: 'Learned', tint: 'primary' });
    expect(lineBadge(line('a', 'white', '1.e4'))).toEqual({ text: 'Learning', tint: 'sky' });
  });
});
