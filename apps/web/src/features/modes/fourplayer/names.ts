import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { FourArmy } from '@rok/shared';

/** Army names to show players; render with `t(ARMY_NAMES[army])`. */
export const ARMY_NAMES: Record<FourArmy, MessageDescriptor> = {
  red: msg({ message: 'Red', context: '4 Player Chess army' }),
  blue: msg({ message: 'Blue', context: '4 Player Chess army' }),
  yellow: msg({ message: 'Yellow', context: '4 Player Chess army' }),
  green: msg({ message: 'Green', context: '4 Player Chess army' }),
};

/** The two Teams pairs by team id. */
export const TEAM_NAMES: Record<string, MessageDescriptor> = {
  'red-yellow': msg`Red + Yellow`,
  'blue-green': msg`Blue + Green`,
};
