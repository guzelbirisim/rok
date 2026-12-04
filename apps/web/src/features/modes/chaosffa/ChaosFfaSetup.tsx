import type { ChaosFfaConfig } from '@rok/shared';
import { useState } from 'react';
import { FFA_DEFAULT_MUTATORS } from '../../chaos/labels';
import { MutatorPicker } from '../../chaos/MutatorPicker';
import type { SetupFormProps } from '../types';

type FfaMutators = Exclude<ChaosFfaConfig['mutators'], 'roll'>;

/** Free-for-all: Standard or Atomic, plus Guests, Fog and Draft (or the dice). Moves are timed, so no clock to pick. */
export function ChaosFfaSetup({ value, onChange }: SetupFormProps<'chaosffa'>) {
  const [last, setLast] = useState<FfaMutators>(value.mutators === 'roll' ? FFA_DEFAULT_MUTATORS : value.mutators);
  return (
    <MutatorPicker
      format="ffa"
      value={value.mutators}
      fallback={last}
      onChange={(mutators) => {
        if (mutators === 'roll') return onChange({ mutators });
        // The picker only offers the cross board's variants here.
        if (mutators.variant !== 'standard' && mutators.variant !== 'atomic') return;
        const picked = { ...mutators, variant: mutators.variant };
        setLast(picked);
        onChange({ mutators: picked });
      }}
    />
  );
}
