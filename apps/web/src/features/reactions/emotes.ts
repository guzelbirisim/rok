import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { type ReactionEmote, STICKERS, type StickerId, type StickerPackId } from '@rok/shared';
import type { IllustrationName } from '@/assets/illustrations';

/** Each emote's picture and its name for screen readers and the picker. */
export const EMOTES: Record<ReactionEmote, { art: IllustrationName; label: MessageDescriptor }> = {
  tomato: { art: 'tomato', label: msg`Throw a tomato` },
  clap: { art: 'clappingHands', label: msg`Clap` },
  laugh: { art: 'tearsOfJoy', label: msg`Laugh` },
  wow: { art: 'astonishedFace', label: msg`Wow` },
  fire: { art: 'fire', label: msg`On fire` },
  heart: { art: 'redHeart', label: msg`Love it` },
  gg: { art: 'handshake', label: msg`Good game` },
  crown: { art: 'crown', label: msg`Great move` },
};

/** Each sticker's name for screen readers and the picker (the art loads with `useStickerArt`). */
export const STICKER_LABELS: Record<StickerId, MessageDescriptor> = {
  rokLaugh: msg`Laugh`,
  rokNice: msg`Nice one`,
  pawnCry: msg`Crying`,
  pawnShock: msg`Shocked`,
  kingAngry: msg`Angry`,
  kingTip: msg`Respect`,
  knightGg: msg`Good game`,
  knightThink: msg`Thinking`,
  gg: msg`Good game`,
  wow: msg`Wow`,
  laughing: msg`Laugh`,
  crying: msg`Crying`,
  thinking: msg`Thinking`,
  oops: msg`Oops`,
  brilliant: msg`Brilliant move`,
  blunder: msg`Blunder`,
  check: msg({ message: 'Check!', context: 'sticker' }),
  mate: msg({ message: 'Checkmate', context: 'sticker' }),
  party: msg`Party time`,
  love: msg`Love it`,
  angry: msg`Grr`,
  sleepy: msg`Your move?`,
};

export const STICKER_PACK_NAMES: Record<StickerPackId, MessageDescriptor> = {
  rokCrew: msg`Rok crew`,
  rokStickers: msg`Rok stickers`,
  chessStickers: msg`Chess stickers`,
  partyStickers: msg`Party stickers`,
};

/** Which sticker packs are animated characters, drawn in code (`assets/characters`) instead of pictures. */
export const CHARACTER_PACKS: Record<StickerPackId, boolean> = {
  rokCrew: true,
  rokStickers: false,
  chessStickers: false,
  partyStickers: false,
};
export const isCharacter = (sticker: StickerId): boolean => CHARACTER_PACKS[STICKERS[sticker]];
