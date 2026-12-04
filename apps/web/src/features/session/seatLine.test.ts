import { describe, expect, it } from 'vitest';
import { seatLine } from './seatLine';
import { tableHeadline, teamCaption } from './teams';

describe('seatLine', () => {
  const base = { active: false, you: false, connected: true, label: 'Board 1 White' };

  it('says whose move it is next to the color', () => {
    expect(seatLine({ ...base, color: 'white', active: true, you: true })).toBe('White · your move');
    expect(seatLine({ ...base, color: 'black', active: true })).toBe('Black · to move');
    expect(seatLine({ ...base, color: 'black' })).toBe('Black');
  });

  it('flags a player who left, even on their turn', () => {
    expect(seatLine({ ...base, color: 'white', active: true, connected: false })).toBe('White · away');
    expect(seatLine({ ...base, connected: false })).toBe('Away');
  });

  it('falls back to the seat label when there is nothing else to say', () => {
    expect(seatLine(base)).toBe('Board 1 White');
  });
});

describe('waiting table copy', () => {
  it('names the host, or says it is yours', () => {
    expect(tableHeadline('kai', '3+0')).toBe('kai opened a table · 3+0');
    expect(tableHeadline(null, '3+0')).toBe('Your table · 3+0');
  });

  it('lists what each seat of a team plays', () => {
    expect(teamCaption([{ label: 'Board 1 White' }, { label: 'Board 2 Black' }])).toBe('Board 1 White, Board 2 Black');
  });
});
