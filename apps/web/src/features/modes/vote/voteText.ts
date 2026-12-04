import type { Color } from '@rok/shared';

/** One line under the title saying who plays whom: "Your team plays White against the Casual bot. Every move is a vote." */
export function voteBlurb(opponent: 'team' | 'computer', you: Color | null, botName: string): string {
  if (opponent === 'computer')
    return `${you ? 'Your team' : 'Everyone here'} plays White against the ${botName} bot. Every move is a vote.`;
  const side = you ? `You're on Team ${you === 'white' ? 'White' : 'Black'}. ` : '';
  return `${side}Team White and Team Black take turns. Every move is a vote.`;
}
