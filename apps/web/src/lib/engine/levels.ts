import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { aiLevel } from '@rok/rules';

// The computer's level names and strengths as players read them. `@rok/rules` keeps the English names
// for the engine settings; screens show these (`t(levelName(n))`) so they follow the page language.

const NAMES: Record<number, MessageDescriptor> = {
  1: msg`First steps`,
  2: msg`Beginner`,
  3: msg`Casual`,
  4: msg`Improving`,
  5: msg`Club player`,
  6: msg`Strong club`,
  7: msg`Expert`,
  8: msg`Master`,
  9: msg`Grandmaster`,
};

/** A computer level's name, like "Club player". */
export function levelName(level: number): MessageDescriptor {
  return NAMES[aiLevel(level).level] ?? msg`Level ${level}`;
}

/** A computer level's rough rating, like "about 1300" or "2200+". */
export function levelStrength(level: number): MessageDescriptor {
  const { strength } = aiLevel(level);
  const rating = Number(strength.match(/\d+/)?.[0]);
  return strength.endsWith('+') ? msg`${rating}+` : msg`about ${rating}`;
}
