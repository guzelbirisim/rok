import type { GameSummary, PlayerInfo } from '@chessdc/shared';
import { describe, expect, it } from 'vitest';
import { formatGameDate, opponentOf, outcomeFor, sideOf } from './gameView';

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
