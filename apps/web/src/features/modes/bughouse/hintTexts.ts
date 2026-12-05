import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { BughouseHint } from '@rok/shared';

/** What each quick-chat chip says, whole sentences so every language can word them its own way. Kept apart from the chips so the mode's metadata can use it. */
export const HINT_TEXTS: Record<BughouseHint, MessageDescriptor> = {
  'need-p': msg`I need a pawn`,
  'need-n': msg`I need a knight`,
  'need-b': msg`I need a bishop`,
  'need-r': msg`I need a rook`,
  'need-q': msg`I need a queen`,
  wait: msg`Hold on`,
  hurry: msg`Go fast`,
  thanks: msg`Thanks!`,
};
