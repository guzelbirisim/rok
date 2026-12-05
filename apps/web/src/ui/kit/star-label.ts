import type { MessageDescriptor } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';

/** Most stars a quest can give. */
export const MAX_STARS = 3;

/** Screen-reader text for a star rating, e.g. "2 of 3 stars". */
export function starsLabel(stars: number, max = MAX_STARS): MessageDescriptor {
  const n = Math.max(0, Math.min(max, Math.round(stars)));
  return msg`${n} of ${plural(max, { one: '# star', other: '# stars' })}`;
}
