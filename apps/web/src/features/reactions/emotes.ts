import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { ReactionEmote } from '@rok/shared';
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
