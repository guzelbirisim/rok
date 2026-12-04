import { describe, expect, it } from 'vitest';
import { tallyColor } from './VoteArrows';
import { voteBlurb } from './voteText';

describe('voteBlurb', () => {
  it('names the bot against the computer', () => {
    expect(voteBlurb('computer', 'white', 'Casual')).toBe('Your team plays White against the Casual bot. Every move is a vote.');
    expect(voteBlurb('computer', null, 'Casual')).toBe('Everyone here plays White against the Casual bot. Every move is a vote.');
  });

  it("tells a team player which side they're on", () => {
    expect(voteBlurb('team', 'black', 'Casual')).toBe("You're on Team Black. Team White and Team Black take turns. Every move is a vote.");
  });
});

describe('tallyColor', () => {
  it('gives the top moves different colors and wraps around', () => {
    expect(new Set([0, 1, 2, 3, 4, 5].map(tallyColor)).size).toBe(6);
    expect(tallyColor(6)).toBe(tallyColor(0));
  });
});
