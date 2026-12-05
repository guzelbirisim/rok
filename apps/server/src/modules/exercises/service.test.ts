import type { MasterGame } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { type ExerciseContent, ExercisesService } from './service';
import type { CountingSource, ThreatSource } from './text';

const game = (id: string, level: number, guessPlies: number): MasterGame => ({
  id,
  title: id,
  place: 'Paris, 1858',
  year: 1858,
  result: '1-0',
  source: 'classic',
  side: 'white',
  hero: 'Morphy',
  level,
  moves: 'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7'.split(' '),
  notes: {},
  guess: Array.from({ length: guessPlies }, (_, i) => ({ ply: 8 + i * 2, played: 'a2a3', win: 50, top: [] })),
});
const counting = (id: string, level: number): CountingSource => ({
  id,
  level,
  fen: 'r1b1k3/1p2q2r/p1n1p3/3pPp2/PN1P2p1/2BB1nPp/5P1P/1R1Q1R1K b q - 4 25',
  uci: 'c6d4',
  san: 'Ncxd4',
  attackers: ['c6', 'f3'],
  defenders: ['c3'],
  safe: true,
  verdict: 'wins',
  pinned: null,
});
const threat = (id: string, level: number): ThreatSource => ({
  id,
  level,
  fen: 'rn2kbnr/pp3ppp/2p1p3/q7/3P1Bb1/2N2N1P/PPP2PP1/R2QKB1R b KQkq - 0 7',
  last: { san: 'h3', from: 'h2', to: 'h3' },
  options: [
    { san: 'Bd2', uci: 'f4d2', threat: false, mate: false },
    { san: 'hxg4', uci: 'h3g4', threat: true, mate: false },
  ],
});

function content(): ExerciseContent {
  return {
    games: [game('a', 1, 12), game('b', 1, 3), game('c', 3, 6)],
    counting: Array.from({ length: 15 }, (_, i) => counting(`n${i}`, i < 12 ? 1 : 2)),
    threats: [threat('t1', 1), threat('t2', 2)],
  };
}

function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a * 16807) % 2147483647;
    return a / 2147483647;
  };
}

describe('ExercisesService', () => {
  it('loads content lazily, once', () => {
    let loads = 0;
    const service = new ExercisesService({
      random: seeded(1),
      load: () => {
        loads++;
        return content();
      },
    });
    expect(loads).toBe(0);
    service.next({ skill: 'counting', level: 1 });
    service.next({ skill: 'threats', level: 1 });
    expect(loads).toBe(1);
  });

  it('draws 10 distinct items of the level', () => {
    const service = new ExercisesService({ random: seeded(2), load: content });
    const set = service.next({ skill: 'counting', level: 1 });
    if (set.skill !== 'counting') throw new Error('skill');
    expect(set.items).toHaveLength(10);
    expect(new Set(set.items.map((i) => i.id)).size).toBe(10);
    expect(set.items.every((i) => i.level === 1)).toBe(true);
  });

  it('picks a guess game with enough moves and a window of at most 10', () => {
    const service = new ExercisesService({ random: seeded(3), load: content });
    for (let i = 0; i < 5; i++) {
      const set = service.next({ skill: 'guess', level: 1 });
      if (set.skill !== 'guess') throw new Error('skill');
      expect(set.game.id).toBe('a');
      expect(set.plies).toHaveLength(10);
    }
  });

  it('serves the hand-written levels and visualization sequences', () => {
    const service = new ExercisesService({ random: seeded(4), load: content });
    const s = service.next({ skill: 'structures', level: 3 });
    expect(s.skill === 'structures' && s.structure.level).toBe(3);
    const p = service.next({ skill: 'good-bad-pieces', level: 5 });
    expect(p.skill === 'good-bad-pieces' && p.pieces.level).toBe(5);
    const v = service.next({ skill: 'visualize', level: 2 });
    if (v.skill !== 'visualize') throw new Error('skill');
    // All three games open the same way, so the sequence is offered once.
    expect(v.items).toHaveLength(1);
    expect(v.items[0]?.moves).toHaveLength(4);
  });

  it('reports missing levels and games as not found', () => {
    const service = new ExercisesService({ random: seeded(5), load: content });
    expect(() => service.next({ skill: 'threats', level: 4 })).toThrow(/No exercises/);
    expect(() => service.next({ skill: 'guess', level: 5 })).toThrow(/No game/);
    expect(() => service.game('zzz')).toThrow(/not found/);
    expect(service.game('c').level).toBe(3);
  });
});
