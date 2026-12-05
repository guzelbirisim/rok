import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { TimeControl } from '@rok/shared';
import { cn } from '@/lib/utils';
import { InfoHint } from '@/ui/kit/InfoHint';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { SETUP_CHOICE, SetupRow } from './SetupRow';
import { describeTimeControl, presetOf, TIME_PRESETS, type TimeCategory } from './timeControl';

const CATEGORY_LABEL: Record<TimeCategory, MessageDescriptor> = {
  bullet: msg`Bullet`,
  blitz: msg`Blitz`,
  rapid: msg`Rapid`,
  untimed: msg`Chill`,
};

export interface TimeControlPickerProps {
  value: TimeControl | null;
  onChange: (tc: TimeControl | null) => void;
  /** Offer the "no clock" choice (default true). Modes that need a clock pass false; `onChange` then never gets null. */
  allowUntimed?: boolean;
  className?: string;
}

/** A row of clock presets ("3+2"), including "no clock". Reusable by any timed mode. */
export function TimeControlPicker({ value, onChange, allowUntimed = true, className }: TimeControlPickerProps) {
  const { t } = useLingui();
  const presets = allowUntimed ? TIME_PRESETS : TIME_PRESETS.filter((p) => p.timeControl !== null);
  return (
    <SetupRow
      label={t`Clock`}
      className={className}
      hint={
        <InfoHint title={msg`How the clock works`} label={msg`How the clock works`}>
          <Trans>
            Each player gets their own time. "3+2" means 3 minutes each, plus 2 seconds added after every move. If your time runs out, you
            lose. 1 and 2 minutes are Bullet (super fast), 3 and 5 are Blitz (fast), 10 and 15 are Rapid (time to think), and No clock lets
            you take as long as you like.
          </Trans>
        </InfoHint>
      }
    >
      <ToggleGroup
        type="single"
        aria-label={t`Time control`}
        value={presetOf(value)?.id ?? ''}
        onValueChange={(id) => {
          const picked = presets.find((p) => p.id === id);
          if (picked) onChange(picked.timeControl);
        }}
        className="grid grid-cols-4 gap-x-2 gap-y-3 sm:flex sm:flex-wrap sm:gap-x-1.5"
      >
        {presets.map((p) => {
          const category = t(CATEGORY_LABEL[p.category]);
          const clock = t(describeTimeControl(p.timeControl));
          return (
            <ToggleGroupItem
              key={p.id}
              value={p.id}
              aria-label={p.timeControl ? `${category} ${clock}` : clock}
              title={category}
              className={cn(
                SETUP_CHOICE,
                'px-2 tabular-nums sm:min-w-12',
                p.timeControl && 'font-display text-base normal-case tracking-normal',
              )}
            >
              {clock}
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>
    </SetupRow>
  );
}
