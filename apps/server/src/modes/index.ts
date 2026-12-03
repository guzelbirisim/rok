import type { ModeId } from '@chessdc/shared';
import type { AnyMode } from '../sessions/types';
import { bughouseMode } from './bughouse/mode';
import { fourPlayerMode } from './fourplayer/mode';
import { handBrainMode } from './handbrain/mode';
import { standardMode } from './standard/mode';
import { voteMode } from './vote/mode';

/** Every playable mode. A new mode adds one line; `satisfies` checks shared declares its types. */
export const modes = {
  bughouse: bughouseMode,
  fourplayer: fourPlayerMode,
  handbrain: handBrainMode,
  standard: standardMode,
  vote: voteMode,
} satisfies Record<ModeId, AnyMode>;
