import type { ChallengeView, LobbySection } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { isAloneInDm } from './dmLobby';

function lobby(over: Partial<LobbySection> = {}): LobbySection {
  return { challenges: [], tables: [], live: [], counts: { openChallenges: 0, tables: 0, live: 0 }, ...over };
}

describe('isAloneInDm', () => {
  it('leads with solo play when you are the only one in a DM, like the DM with the Rok app', () => {
    expect(isAloneInDm(true, 1, lobby())).toBe(true);
    // Live games elsewhere in the community don't bring anyone into this DM; they get a Watch all card instead.
    expect(isAloneInDm(true, 1, lobby({ counts: { openChallenges: 0, tables: 0, live: 3 } }))).toBe(true);
  });

  it('keeps the usual lobby when a friend is in the DM or group DM with you', () => {
    expect(isAloneInDm(true, 2, lobby())).toBe(false);
  });

  it('keeps the usual lobby in a server channel, where friends can still join', () => {
    expect(isAloneInDm(false, 1, lobby())).toBe(false);
  });

  it('keeps the usual lobby while your own challenge or table is open, so you can cancel it', () => {
    const challenge = { id: 'c1' } as ChallengeView;
    expect(isAloneInDm(true, 1, lobby({ challenges: [challenge] }))).toBe(false);
    expect(isAloneInDm(true, 1, lobby({ counts: { openChallenges: 0, tables: 1, live: 0 } }))).toBe(false);
  });
});
