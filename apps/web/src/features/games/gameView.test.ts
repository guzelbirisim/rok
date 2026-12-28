import type { GameSummary, PlayerInfo } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { i18nIn } from '@/lib/i18n/testing';
import { formatGameDate, opponentOf, outcomeFor, questRowStars, rowChip, rowResult, rowTint, rowTitle, sideOf } from './gameView';

const en = await i18nIn('en');

const alice: PlayerInfo = { kind: 'user', user: { id: 'a', name: 'Alice', avatarUrl: '' } };
const bob: PlayerInfo = { kind: 'user', user: { id: 'b', name: 'Bob', avatarUrl: '' } };
const team: PlayerInfo = { kind: 'team', name: 'Team', members: [{ id: 'c', name: 'Cat', avatarUrl: '' }] };
const game = (white: PlayerInfo, black: PlayerInfo, result: GameSummary['result']) => ({ white, black, result });

describe('questRowStars', () => {
  it('shows the stars the server stored, not the ones its moves would get, and none until it has them', () => {
    expect(questRowStars({ moveCount: 21, meta: { quest: { stars: 2 } } }, 'win')).toBe(2);
    expect(questRowStars({ moveCount: 21, meta: { quest: { stars: null } } }, 'win')).toBeNull();
  });

  it('counts moves for Daily games stored before stars were kept', () => {
    expect(questRowStars({ moveCount: 21 }, 'win')).toBe(3);
    expect(questRowStars({ moveCount: 21 }, 'loss')).toBe(0);
  });
});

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
    expect(rowTitle(en, row, 'a')).toBe('vs Bob, Cat');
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
    expect(rowTitle(en, teams, 'a')).toBe('with Cat vs Bob, Dan');
    expect(rowResult(en, teams, 'a')).toBe('Lost');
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
    expect(formatGameDate(en, new Date(2026, 11, 3, 1).getTime(), now)).toBe('Today');
    expect(formatGameDate(en, new Date(2026, 11, 2, 23).getTime(), now)).toBe('Yesterday');
    expect(formatGameDate(en, new Date(2026, 10, 29).getTime(), now)).toBe('4 days ago');
  });
  it('falls back to a short date, with the year only when it differs', () => {
    expect(formatGameDate(en, new Date(2026, 2, 4).getTime(), now)).toBe('Mar 4');
    expect(formatGameDate(en, new Date(2024, 2, 4).getTime(), now)).toBe('Mar 4, 2024');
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
    expect(rowChip(en, row({ origin: 'daily' }))).toBe('Quest');
    expect(rowChip(en, row({ origin: 'daily', meta: { quest: { stars: 1, practice: true } } }))).toBe('Quest practice');
    expect(rowChip(en, row({ origin: 'computer', black: { kind: 'ai', level: 5 } }))).toBe('Bot · Club player');
    expect(rowChip(en, row({ mode: 'bughouse' }))).toBe('Bughouse');
    expect(rowChip(en, row({ mode: 'simul', timeControl: null }))).toBe('Simul');
    expect(rowTint(row({ mode: 'simul' }))).toBe('mint');
    expect(rowChip(en, row({}))).toBe('Classic 3+2');
    expect(rowChip(en, row({ timeControl: null }))).toBe('Classic');
    const chaos = { variant: 'atomic', guests: false, fog: true, draft: false, label: 'Chaos · Atomic + Fog', reason: 'explosion' };
    expect(rowChip(en, row({ mode: 'chaos', meta: { chaos } }))).toBe('Chaos · Atomic + Fog');
    expect(rowTint(row({ mode: 'chaos', meta: { chaos } }))).toBe('mint');
    // Vote chess is retired; its stored games keep their name.
    expect(rowChip(en, row({ mode: 'vote' }))).toBe('Vote chess');
    expect(rowTint(row({ mode: 'vote' }))).toBe('pink');
  });

  it('names a Chaos game in the page language, not the English label the server stored', async () => {
    const chaos = { variant: 'atomic', guests: false, fog: true, draft: false, label: 'Chaos · Atomic + Fog', reason: 'explosion' };
    expect(rowChip(await i18nIn('tr'), row({ mode: 'chaos', meta: { chaos } }))).toBe('Kaos · Atom + Sis');
  });

  it('names the opponent, teammates and bots', () => {
    expect(rowTitle(en, row({}), 'a')).toBe('vs Bob');
    expect(rowTitle(en, row({ black: { kind: 'ai', level: 3 } }), 'a')).toBe('vs Casual bot');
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
    expect(rowTitle(en, row({ white: mine, black: theirs }), 'a')).toBe('with kai vs mira + lou');
    expect(rowTitle(en, row({}), 'z')).toBe('Alice vs Bob');
  });

  it('says how it went', () => {
    expect(rowResult(en, row({}), 'a')).toBe('Won');
    expect(rowResult(en, row({ origin: 'computer', black: { kind: 'ai', level: 5 } }), 'a')).toBe('Won · 23 moves');
    expect(rowResult(en, row({ termination: 'timeout' }), 'b')).toBe('Lost on time');
    expect(rowResult(en, row({ result: '1/2-1/2', termination: 'agreement' }), 'b')).toBe('Draw');
    expect(rowResult(en, row({}), 'z')).toBe('1-0');
    expect(rowResult(en, row({ result: null, termination: 'aborted' }), 'a')).toBe('No result');
  });
});
