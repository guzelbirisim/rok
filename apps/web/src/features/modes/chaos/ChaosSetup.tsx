import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import type { ChaosConfig, ChaosMutators } from '@rok/shared';
import { useState } from 'react';
import { cn } from '@/lib/utils';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { DUEL_DEFAULT_MUTATORS as DEFAULT_MUTATORS } from '../../chaos/labels';
import { MutatorPicker } from '../../chaos/MutatorPicker';
import { SETUP_CHOICE, SetupRow } from '../shared/SetupRow';
import { TimeControlPicker } from '../shared/TimeControlPicker';
import type { SetupFormProps } from '../types';

const COLORS: { value: ChaosConfig['color']; label: MessageDescriptor }[] = [
  { value: 'white', label: msg`White` },
  { value: 'random', label: msg`Random` },
  { value: 'black', label: msg`Black` },
];

/** Duel: the mutators (or the dice), the clock and your color. */
export function ChaosSetup({ value, onChange }: SetupFormProps<'chaos'>) {
  const { t } = useLingui();
  const [last, setLast] = useState<ChaosMutators>(value.mutators === 'roll' ? DEFAULT_MUTATORS : value.mutators);
  return (
    <div className="flex flex-col gap-y-4">
      <MutatorPicker
        format="duel"
        value={value.mutators}
        fallback={last}
        onChange={(mutators) => {
          if (mutators !== 'roll') setLast(mutators);
          onChange({ ...value, mutators });
        }}
      />
      <TimeControlPicker value={value.timeControl} onChange={(timeControl) => onChange({ ...value, timeControl })} />
      <SetupRow label={t`Your color`}>
        <ToggleGroup
          type="single"
          aria-label={t`Your color`}
          value={value.color}
          onValueChange={(color) => {
            const picked = COLORS.find((c) => c.value === color);
            if (picked) onChange({ ...value, color: picked.value });
          }}
          className="grid grid-cols-3 gap-x-2 gap-y-3 sm:flex"
        >
          {COLORS.map((c) => (
            <ToggleGroupItem key={c.value} value={c.value} className={cn(SETUP_CHOICE, 'px-2.5')}>
              {t(c.label)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </SetupRow>
    </div>
  );
}
