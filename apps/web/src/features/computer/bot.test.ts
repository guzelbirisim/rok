import type { GameSummary, PlayerInfo } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { inEnglish } from '@/lib/i18n/testing';
import { botAcceptsDraw, botLine, botRecords, recordLine, whosBetter } from './bot';

const me: PlayerInfo = { kind: 'user', user: { id: 'u1', name: 'Ada', avatarUrl: '' } };
const bot = (level: number): PlayerInfo => ({ kind: 'ai', level });
type G = Pick<GameSummary, 'white' | 'black' | 'result' | 'moveCount'>;

describe('botRecords', () => {
  it('counts wins per level and keeps the shortest one with its stars', () => {
    const games: G[] = [
      { white: me, black: bot(5), result: '1-0', moveCount: 103 }, // 52 moves: 1 star
      { white: bot(5), black: me, result: '0-1', moveCount: 46 }, // 23 moves: 3 stars
      { white: me, black: bot(5), result: '0-1', moveCount: 20 }, // a loss
      { white: me, black: bot(2), result: '1/2-1/2', moveCount: 60 }, // a draw
      { white: me, black: me, result: '1-0', moveCount: 10 }, // not a bot game
    ];
    const records = botRecords(games);
    expect(records.get(5)).toEqual({ wins: 2, bestMoves: 23, stars: 3 });
    expect(records.get(2)).toEqual({ wins: 0, bestMoves: null, stars: 0 });
    expect(records.has(1)).toBe(false);
  });
});

describe('recordLine', () => {
  it('reads naturally for none, one and many wins', () => {
    expect(inEnglish(recordLine(undefined))).toBe('Not beaten yet.');
    expect(inEnglish(recordLine({ wins: 1, bestMoves: 52, stars: 1 }))).toBe('You beat it once, in 52 moves.');
    expect(inEnglish(recordLine({ wins: 3, bestMoves: 23, stars: 3 }))).toBe('You beat it 3 times. Best: 23 moves.');
  });
});

describe('whosBetter', () => {
  it('fills from the player side and names who is better', () => {
    expect(whosBetter(0).pct).toBe(50);
    expect(inEnglish(whosBetter(0).caption)).toBe('About even');
    expect(inEnglish(whosBetter(80).caption)).toBe('About even, a little better for you');
    expect(inEnglish(whosBetter(-200).caption)).toBe('Better for the bot');
    expect(whosBetter(-200).pct).toBeLessThan(50);
    expect(whosBetter(99_995).pct).toBe(100);
    expect(inEnglish(whosBetter(99_995).caption)).toBe('You can force checkmate!');
    expect(whosBetter(null).pct).toBe(50);
  });
});

describe('botAcceptsDraw', () => {
  it('takes a draw only after 10 moves when it is not better', () => {
    expect(botAcceptsDraw(0, 10)).toBe(false);
    expect(botAcceptsDraw(0, 20)).toBe(true);
    expect(botAcceptsDraw(-120, 30)).toBe(false);
    expect(botAcceptsDraw(null, 30)).toBe(false);
  });
});

describe('botLine', () => {
  const step = (san: string, side: 'white' | 'black', extra: { captured?: boolean; check?: boolean } = {}) => ({
    san,
    side,
    captured: extra.captured ?? false,
    check: extra.check ?? false,
  });

  it('greets, reacts to its own moves and to yours', () => {
    expect(inEnglish(botLine({ steps: [], color: 'white', outcome: null }))).toBe('You go first. Good luck!');
    expect(inEnglish(botLine({ steps: [step('e4', 'white')], color: 'black', outcome: null }))).toBe('Your move.');
    expect(inEnglish(botLine({ steps: [step('Bxf7+', 'white', { captured: true, check: true })], color: 'black', outcome: null }))).toBe(
      'Check! Your move.',
    );
    expect(inEnglish(botLine({ steps: [step('Nxe5', 'black', { captured: true })], color: 'white', outcome: null, captured: 'n' }))).toBe(
      'Took your knight. Your move.',
    );
    expect(inEnglish(botLine({ steps: [step('O-O', 'black')], color: 'white', outcome: null }))).toBe('Tucking my king away. Your move.');
    expect(inEnglish(botLine({ steps: [step('e4', 'white')], color: 'white', outcome: null }))).toBe('Hmm, let me think...');
    expect(inEnglish(botLine({ steps: [step('e4', 'white')], color: 'white', outcome: 'win' }))).toBe('Well played. You got me!');
  });
});
