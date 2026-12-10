/** Whether the signed-in player is in the official Rok Discord server; `unknown` when Discord couldn't say. */
export type CommunityMembership = 'member' | 'not_member' | 'unknown';

/** Where the "Join the Rok server" invite shows: after a first win, on the Daily quest result, the You page, under What's new. */
export const COMMUNITY_CARD_PLACES = ['first_win', 'quest', 'you', 'whats_new'] as const;
export type CommunityCardPlace = (typeof COMMUNITY_CARD_PLACES)[number];
