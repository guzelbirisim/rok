import { describe, expect, it } from 'vitest';
import { type ChaosFormat, createConfig, rollMutators, seededRandom } from './config';
import { autoComplete, autoPlace } from './draft';
import { viewFor } from './fog';
import { newGame, play, randomMove } from './game';
import { enemiesOf, kingAttacked, rulesOf } from './moves';
import { kingSquares } from './position';
import { deserialize, serialize } from './serialize';

// Seeded random games over rolled mutators (guests always on) hunt for crashes and broken
// invariants that hand-picked positions miss.
describe('random playouts', () => {
  for (const format of ['duel', 'ffa'] as ChaosFormat[]) {
    it(`keep ${format} games consistent`, () => {
      for (let seed = 1; seed <= 12; seed++) {
        const random = seededRandom(seed);
        const mutators = { ...rollMutators(random, format), guests: true };
        const config = createConfig(mutators, { format, seed });
        const placements = Object.fromEntries(config.armies.map((army) => [army, autoPlace(autoComplete({ a: 1, m: 2 }))]));
        let game = newGame(config, config.draft ? placements : undefined);
        const r = rulesOf(config);
        for (let ply = 0; ply < 120 && !game.outcome; ply++) {
          const mover = game.position.turn;
          const move = randomMove(game, random);
          expect(move, `${seed} ${ply}`).not.toBeNull();
          game = play(game, move!);
          if (r.check && !game.outcome) {
            const pos = game.position;
            const enemies = enemiesOf(pos, mover);
            expect(kingSquares(r.geo, pos.board, mover).some((k) => kingAttacked(r, pos.board, k, enemies))).toBe(false);
          }
          for (const army of config.armies) viewFor(game, army);
        }
        expect(deserialize(serialize(game))).toEqual(game);
      }
    });
  }
});
