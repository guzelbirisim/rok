import type { GameSummary, PlayerInfo } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { formatGameDate, opponentOf, outcomeFor, rowChip, rowResult, rowTint, rowTitle, sideOf } from './gameView';

const alice: PlayerInfo = { kind: 'user', user: { id: 'a', name: 'Alice', avatarUrl: '' } };
const bob: PlayerInfo = { kind: 'user', user: { id: 'b', name: 'Bob', avatarUrl: '' } };
const team: PlayerInfo = { kind: 'team', name: 'Team', members: [{ id: 'c', name: 'Cat', avatarUrl: '' }] };
const game = (white: PlayerInfo, black: PlayerInfo, result: GameSummary['result']) => ({ white, black, result });

describe('outcomeFor', () => {
  it('reads the result from either side', () => {
    expect(outcomeFor(game(alice, bob, '1-0'), 'a')).toBe('win');
    expect(outcomeFor(game(alice, bob, '1-0'), 'b')).toBe('loss');
    expect(outcomeFor(game(bob, alice, '1-0'), 'a')).toBe('loss');
    expect(outcomeFor(game(bob, alice, '1/2-1/2'), 'a')).toBe('draw');
    expect(outcomeFor(game(team, bob, '0-1'), 'c')).toBe('loss');
  });

  it('has no outcome for aborted games or games the user did not play', () => {
    expect(outcomeFor(game(alice, bob, null), 'a')).toBe('none');
    expect(outcomeFor(game(alice, bob, '1-0'), 'z')).toBe('none');
  });
});

describe('games with seats (more than two players)', () => {
  const cat: PlayerInfo = { kind: 'user', user: { id: 'c', name: 'Cat', avatarUrl: '' } };
  const dan: PlayerInfo = { kind: 'user', user: { id: 'd', name: 'Dan', avatarUrl: '' } };
  const ffa = (winners: string[]) => ({
    ...game(alice, bob, '1-0' as const),
    meta: {
      seats: [
        { seat: 'red', team: 'red', player: alice },
        { seat: 'blue', team: 'blue', player: bob },
        { seat: 'yellow', team: 'yellow', player: cat },
      ],
      winners,
    },
  });

  it('reads the outcome from the winning teams', () => {
    expect(outcomeFor(ffa(['yellow']), 'c')).toBe('win');
    expect(outcomeFor(ffa(['yellow']), 'a')).toBe('loss');
    expect(outcomeFor(ffa([]), 'b')).toBe('draw');
    expect(outcomeFor(ffa(['yellow']), 'z')).toBe('none');
  });

  it('names partners and every opponent', () => {
    const row = {
      ...ffa(['red']),
      origin: 'live' as const,
      mode: 'fourplayer',
      timeControl: null,
      termination: 'checkmate' as const,
      moveCount: 9,
    };
    expect(rowTitle(row, 'a')).toBe('vs Bob, Cat');
    const teams = {
      ...row,
      meta: {
        seats: [
          { seat: 'a', team: 'one', player: alice },
          { seat: 'b', team: 'two', player: bob },
          { seat: 'c', team: 'one', player: cat },
          { seat: 'd', team: 'two', player: dan },
        ],
        winners: ['two'],
      },
    };
    expect(rowTitle(teams, 'a')).toBe('with Cat vs Bob, Dan');
    expect(rowResult(teams, 'a')).toBe('Lost');
  });
});

describe('sides', () => {
  it('finds the side and the opponent', () => {
    expect(sideOf(game(team, alice, null), 'c')).toBe('white');
    expect(opponentOf(game(alice, bob, null), 'b')).toBe(alice);
    expect(opponentOf(game(alice, bob, null), 'z')).toBeNull();
  });
});

describe('formatGameDate', () => {
  const now = new Date(2026, 11, 3, 15).getTime();
  it('uses friendly words for recent days', () => {
    expect(formatGameDate(new Date(2026, 11, 3, 1).getTime(), now)).toBe('Today');
    expect(formatGameDate(new Date(2026, 11, 2, 23).getTime(), now)).toBe('Yesterday');
    expect(formatGameDate(new Date(2026, 10, 29).getTime(), now)).toBe('4 days ago');
  });
  it('falls back to a short date, with the year only when it differs', () => {
    expect(formatGameDate(new Date(2026, 2, 4).getTime(), now)).toBe('Mar 4');
    expect(formatGameDate(new Date(2024, 2, 4).getTime(), now)).toBe('Mar 4, 2024');
  });
});

describe('history rows', () => {
  const row = (over: Partial<GameSummary>): GameSummary => ({
    id: 'g',
    mode: 'standard',
    origin: 'live',
    white: alice,
    black: bob,
    timeControl: { initialMs: 180_000, incrementMs: 2000 },
    result: '1-0',
    termination: 'checkmate',
    moveCount: 45,
    endedAt: 0,
    ...over,
  });

  it('labels the chip by where the game came from', () => {
    expect(rowChip(row({ origin: 'daily' }))).toBe('Quest');
    expect(rowChip(row({ origin: 'computer', black: { kind: 'ai', level: 5 } }))).toBe('Bot · Club player');
    expect(rowChip(row({ mode: 'bughouse' }))).toBe('Bughouse');
    expect(rowChip(row({}))).toBe('Classic 3+2');
    expect(rowChip(row({ timeControl: null }))).toBe('Classic');
    const chaos = { variant: 'atomic', guests: false, fog: true, draft: false, label: 'Chaos · Atomic + Fog', reason: 'explosion' };
    expect(rowChip(row({ mode: 'chaos', meta: { chaos } }))).toBe('Chaos · Atomic + Fog');
    expect(rowTint(row({ mode: 'chaos', meta: { chaos } }))).toBe('mint');
    // Vote chess is retired; its stored games keep their name.
    expect(rowChip(row({ mode: 'vote' }))).toBe('Vote chess');
    expect(rowTint(row({ mode: 'vote' }))).toBe('pink');
  });

  it('names the opponent, teammates and bots', () => {
    expect(rowTitle(row({}), 'a')).toBe('vs Bob');
    expect(rowTitle(row({ black: { kind: 'ai', level: 3 } }), 'a')).toBe('vs Casual bot');
    const mine: PlayerInfo = {
      kind: 'team',
      name: 'A',
      members: [
        { id: 'a', name: 'Alice', avatarUrl: '' },
        { id: 'k', name: 'kai', avatarUrl: '' },
      ],
    };
    const theirs: PlayerInfo = {
      kind: 'team',
      name: 'B',
      members: [
        { id: 'm', name: 'mira', avatarUrl: '' },
        { id: 'l', name: 'lou', avatarUrl: '' },
      ],
    };
    expect(rowTitle(row({ white: mine, black: theirs }), 'a')).toBe('with kai vs mira + lou');
    expect(rowTitle(row({}), 'z')).toBe('Alice vs Bob');
  });

  it('says how it went', () => {
    expect(rowResult(row({}), 'a')).toBe('Won');
    expect(rowResult(row({ origin: 'computer', black: { kind: 'ai', level: 5 } }), 'a')).toBe('Won · 23 moves');
    expect(rowResult(row({ termination: 'timeout' }), 'b')).toBe('Lost on time');
    expect(rowResult(row({ result: '1/2-1/2', termination: 'agreement' }), 'b')).toBe('Draw');
    expect(rowResult(row({}), 'z')).toBe('1-0');
    expect(rowResult(row({ result: null, termination: 'aborted' }), 'a')).toBe('No result');
  });
});
