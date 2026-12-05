import { describe, expect, it } from 'vitest';
import { newGame } from './game';
import { applyAction, type FourAction, type FourStep, recordingRandom, replayGame } from './replay';

/** A seeded random, so walking kings take a varied but repeatable path. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1_103_515_245 + 12_345) % 2 ** 31;
    return s / 2 ** 31;
  };
}

describe('4 Player Chess replays', () => {
  it('replays a 1v1v1 with a walking king move for move, points and the end included', () => {
    const random = seeded(7);
    const actions: [FourStep['army'], FourAction][] = [
      ['red', { type: 'move', uci: 'h2h3' }],
      ['blue', { type: 'move', uci: 'b8c8' }],
      ['yellow', { type: 'move', uci: 'g13g12' }],
      ['red', { type: 'move', uci: 'i2i3' }],
      ['blue', { type: 'move', uci: 'b9c9' }],
      ['yellow', { type: 'resign', reason: 'resigned' }],
      ['red', { type: 'move', uci: 'k2k3' }],
      ['blue', { type: 'move', uci: 'b10c10' }],
      ['red', { type: 'resign', reason: 'timeout' }],
    ];
    let game = newGame('ffa', ['green']);
    const steps: FourStep[] = [];
    for (const [army, action] of actions) {
      const recorder = recordingRandom(random);
      game = applyAction(game, army, action, recorder.random);
      steps.push({ army, action, rolls: recorder.rolls });
    }
    expect(game.outcome).toMatchObject({ winners: ['blue'], reason: 'timeout', loser: 'red' });
    expect(steps.some((s) => s.rolls.length > 0)).toBe(true);

    const replayed = replayGame('ffa', ['green'], JSON.parse(JSON.stringify(steps)));
    expect(replayed).toHaveLength(steps.length + 1);
    expect(replayed[0]).toEqual(newGame('ffa', ['green']));
    expect(replayed.at(-1)).toEqual(game);
  });

  it('refuses a step that no longer fits the game', () => {
    expect(() => replayGame('teams', [], [{ army: 'blue', action: { type: 'move', uci: 'b7c7' }, rolls: [] }])).toThrow();
  });
});
