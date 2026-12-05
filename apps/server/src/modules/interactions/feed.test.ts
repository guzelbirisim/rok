import { describe, expect, it } from 'vitest';
import { i18nFor } from '../../i18n';
import {
  clockOf,
  dayStats,
  type GamePlay,
  gameLine,
  liveLine,
  podiumOf,
  reasonText,
  relativeTime,
  type TournamentPlay,
  tournamentLine,
} from './feed';

const en = i18nFor('en');
const tr = i18nFor('tr');
const name = (id: string) => `**${id}**`;
const blitz = { initialMs: 180_000, incrementMs: 2_000 };

const game = (winners: string[], others: string[], extra: Partial<GamePlay> = {}): GamePlay => ({
  kind: 'game',
  mode: 'standard',
  clock: blitz,
  tournament: false,
  result: 'win',
  winners,
  others,
  ...extra,
});

describe('play lines', () => {
  it('tells wins, team games, free-for-alls, draws and games against the computer', () => {
    expect(gameLine(en, game(['alice'], ['bob']), name)).toBe('♟️ **alice** beat **bob** · Classic 3+2');
    expect(gameLine(en, game(['a', 'b'], ['c', 'd'], { mode: 'bughouse' }), name)).toBe(
      '♟️ **a** and **b** beat **c** and **d** · Bughouse 3+2',
    );
    expect(gameLine(en, game(['a'], ['b', 'c', 'd'], { mode: 'chaosffa', clock: null }), name)).toBe(
      '♟️ **a** beat **b**, **c**, and **d** · Chaos Free-for-all',
    );
    expect(gameLine(en, game([], ['a', 'b'], { result: 'draw', mode: 'chaos' }), name)).toBe('🤝 **a** and **b** drew · Chaos Duel 3+2');
    expect(gameLine(en, game(['a'], [], { mode: 'fourplayer', clock: null }), name)).toBe('♟️ **a** won · 4 Player Chess');
    expect(gameLine(en, game([], ['a']), name)).toBe('♟️ **a** lost · Classic 3+2');
  });

  it('tells how a game ended, in the channel language', () => {
    expect(gameLine(en, game(['alice'], ['bob'], { reason: 'checkmate' }), name)).toBe(
      '♟️ **alice** beat **bob** · by checkmate · Classic 3+2',
    );
    expect(gameLine(en, game(['alice'], ['bob'], { reason: 'timeout' }), name)).toBe('♟️ **alice** beat **bob** · on time · Classic 3+2');
    expect(gameLine(en, game([], ['a', 'b'], { result: 'draw', reason: 'threefold' }), name)).toBe(
      '🤝 **a** and **b** drew · by repetition · Classic 3+2',
    );
    expect(gameLine(tr, game(['alice'], ['bob'], { reason: 'checkmate' }), name)).toBe(
      '♟️ **alice**, **bob** karşısında kazandı · şah matla · Klasik 3+2',
    );
    expect(['resign', 'abandoned', 'timeout', 'agreement'].map((r) => reasonText(tr, r))).toEqual([
      'terk ederek',
      'oyunu bıraktığı için',
      'süre bitince',
      'anlaşmayla',
    ]);
    // A mode's own reasons, and older plays that kept none, say nothing.
    expect(reasonText(en, 'king-captured')).toBeNull();
    expect(reasonText(en, undefined)).toBeNull();
    expect(relativeTime(1_765_000_000_999)).toBe('<t:1765000000:R>');
  });

  it('speaks Turkish', () => {
    expect(gameLine(tr, game(['alice'], ['bob']), name)).toBe('♟️ **alice**, **bob** karşısında kazandı · Klasik 3+2');
    expect(gameLine(tr, game([], ['a', 'b'], { result: 'draw', mode: 'handbrain' }), name)).toBe(
      '🤝 **a** ve **b** berabere kaldı · El ve beyin 3+2',
    );
    expect(liveLine(tr, { mode: 'standard', clock: { initialMs: 600_000, incrementMs: 0 }, userIds: ['a', 'b'] }, name)).toBe(
      '🎮 **a** ve **b** oynuyor · Klasik 10+0',
    );
    const won: TournamentPlay = { kind: 'tournament', event: 'finished', format: 'arena', name: 'Cuma', winnerId: 'a' };
    expect(tournamentLine(tr, won, name)).toBe('🏆 **a** arenayı kazandı: **Cuma**');
  });

  it('tells tournaments starting and ending, with or without a winner, names shown as typed', () => {
    const t = (extra: Partial<TournamentPlay>): TournamentPlay => ({
      kind: 'tournament',
      event: 'started',
      format: 'arena',
      name: 'Friday_blitz',
      winnerId: null,
      ...extra,
    });
    expect(tournamentLine(en, t({}), name)).toBe('🏁 The arena **Friday\\_blitz** started');
    expect(tournamentLine(en, t({ event: 'finished', format: 'roundRobin', winnerId: 'a' }), name)).toBe(
      '🏆 **a** won the round robin **Friday\\_blitz**',
    );
    expect(tournamentLine(en, t({ event: 'finished' }), name)).toBe('🏁 The arena **Friday\\_blitz** is over');
  });

  it('says who is playing right now', () => {
    expect(liveLine(en, { mode: 'standard', clock: null, userIds: ['a'] }, name)).toBe('🎮 **a** is playing · Classic');
    expect(liveLine(en, { mode: 'bughouse', clock: blitz, userIds: ['a', 'b', 'c', 'd'] }, name)).toBe(
      '🎮 **a**, **b**, **c**, and **d** are playing · Bughouse 3+2',
    );
  });

  it('reads the clock from any mode settings that have one', () => {
    expect(clockOf({ timeControl: blitz, color: 'white' })).toEqual(blitz);
    expect(clockOf({ timeControl: null })).toBeNull();
    expect(clockOf({ rules: [] })).toBeNull();
    expect(clockOf(null)).toBeNull();
  });
});

describe('day stats', () => {
  it('counts games and players, ranks winners and finds the longest winning streak', () => {
    const stats = dayStats([
      game(['bob'], ['carol']),
      game(['alice'], ['bob']),
      game(['alice'], ['carol']),
      game([], ['alice', 'bob'], { result: 'draw' }),
      game(['bob'], ['dan'], { tournament: true }),
      game(['bob', 'erin'], ['carol', 'dan'], { mode: 'bughouse' }),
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
    expect(podiumOf(dayStats([game([], ['a', 'b'], { result: 'draw' }), game([], ['c'])]))).toBeNull();
    expect(podiumOf(dayStats([]))).toBeNull();
  });
});
