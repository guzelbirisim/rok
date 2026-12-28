import { describe, expect, it } from 'vitest';
import { i18nFor } from '../../i18n';
import { dayStats, podiumOf, type TournamentPlay, tournamentLine } from './feed';
import type { CommunityPlay } from './schema';

const en = i18nFor('en');
const tr = i18nFor('tr');
const name = (id: string) => `**${id}**`;

const game = (winners: string[], others: string[], result: 'win' | 'draw' = 'win'): CommunityPlay => ({
  kind: 'game',
  mode: 'standard',
  result,
  winners,
  others,
});

describe('tournament lines', () => {
  it('speaks Turkish', () => {
    const won: TournamentPlay = { kind: 'tournament', event: 'finished', format: 'arena', name: 'Cuma', winnerId: 'a' };
    expect(tournamentLine(tr, won, name)).toBe('🏆 **a** arenayı kazandı: **Cuma**');
  });

  it('tells tournaments ending, with or without a winner, names shown as typed', () => {
    const t = (extra: Partial<TournamentPlay>): TournamentPlay => ({
      kind: 'tournament',
      event: 'finished',
      format: 'arena',
      name: 'Friday_blitz',
      winnerId: null,
      ...extra,
    });
    expect(tournamentLine(en, t({ format: 'roundRobin', winnerId: 'a' }), name)).toBe('🏆 **a** won the round robin **Friday\\_blitz**');
    expect(tournamentLine(en, t({}), name)).toBe('🏁 The arena **Friday\\_blitz** is over');
  });
});

describe('day stats', () => {
  it('counts games and players, ranks winners and finds the longest winning streak', () => {
    const stats = dayStats([
      game(['bob'], ['carol']),
      game(['alice'], ['bob']),
      game(['alice'], ['carol']),
      game([], ['alice', 'bob'], 'draw'),
      game(['bob'], ['dan']),
      game(['bob', 'erin'], ['carol', 'dan']),
      game(['bob'], ['alice']),
      { kind: 'tournament', event: 'started', format: 'arena', name: 'Fri', winnerId: null },
      { kind: 'tournament', event: 'finished', format: 'arena', name: 'Fri', winnerId: 'bob' },
    ]);
    expect(stats).toMatchObject({
      games: 7,
      players: 5,
      winners: [
        { id: 'bob', wins: 4 },
        { id: 'alice', wins: 2 },
        { id: 'erin', wins: 1 },
      ],
      // alice's two in a row came first; the draw ended them. bob then won three in a row.
      streak: { id: 'bob', wins: 3 },
      finished: [{ name: 'Fri', winnerId: 'bob' }],
    });
    expect(dayStats([game(['a'], ['b']), game(['b'], ['a'])]).streak).toBeNull();
  });
});

describe('podium', () => {
  it('ranks the top winners, ties sharing a place, with the streak and the last tournament champion', () => {
    const podium = podiumOf(
      dayStats([
        game(['bob'], ['carol']),
        game(['alice'], ['bob']),
        game(['alice'], ['carol']),
        game(['bob'], ['dan']),
        game(['dan'], ['erin']),
        { kind: 'tournament', event: 'finished', format: 'arena', name: 'Fri', winnerId: 'bob' },
        { kind: 'tournament', event: 'finished', format: 'roundRobin', name: 'Club', winnerId: 'alice' },
        { kind: 'tournament', event: 'finished', format: 'arena', name: 'Empty', winnerId: null },
      ]),
    );
    expect(podium).toEqual({
      games: 5,
      players: 5,
      // bob and alice both won twice: both first, bob ahead for getting there first; dan third.
      places: [
        { id: 'bob', wins: 2, rank: 1 },
        { id: 'alice', wins: 2, rank: 1 },
        { id: 'dan', wins: 1, rank: 3 },
      ],
      streak: { id: 'alice', wins: 2 },
      champion: { kind: 'tournament', event: 'finished', format: 'roundRobin', name: 'Club', winnerId: 'alice' },
    });
  });

  it('has no podium when nobody won a game', () => {
    expect(podiumOf(dayStats([game([], ['a', 'b'], 'draw'), game([], ['c'])]))).toBeNull();
    expect(podiumOf(dayStats([]))).toBeNull();
  });
});
