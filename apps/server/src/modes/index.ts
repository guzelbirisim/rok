import type { ModeId } from '@rok/shared';
import type { AnyMode } from '../sessions/types';
import { bughouseMode } from './bughouse/mode';
import { chaosMode } from './chaos/mode';
import { chaosFfaMode } from './chaosffa/mode';
import { fourPlayerMode } from './fourplayer/mode';
import { handBrainMode } from './handbrain/mode';
import { simulMode } from './simul/mode';
import { standardMode } from './standard/mode';
import { voteMode } from './vote/mode';

/** Every playable mode. A new mode adds one line; `satisfies` checks shared declares its types. */
export const modes = {
  bughouse: bughouseMode,
  chaos: chaosMode,
  chaosffa: chaosFfaMode,
  fourplayer: fourPlayerMode,
  handbrain: handBrainMode,
  simul: simulMode,
  standard: standardMode,
  vote: voteMode,
} satisfies Record<ModeId, AnyMode>;
