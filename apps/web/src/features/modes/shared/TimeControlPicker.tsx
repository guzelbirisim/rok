import type { TimeControl } from '@rok/shared';
import { cn } from '@/lib/utils';
import { InfoHint } from '@/ui/kit/InfoHint';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { SETUP_CHOICE, SetupRow } from './SetupRow';
import { describeTimeControl, presetOf, TIME_PRESETS, type TimeCategory } from './timeControl';

const CATEGORY_LABEL: Record<TimeCategory, string> = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', untimed: 'Chill' };

export interface TimeControlPickerProps {
  value: TimeControl | null;
  onChange: (tc: TimeControl | null) => void;
  /** Offer the "no clock" choice (default true). Modes that need a clock pass false; `onChange` then never gets null. */
  allowUntimed?: boolean;
  className?: string;
}

/** A row of clock presets ("3+2"), including "no clock". Reusable by any timed mode. */
export function TimeControlPicker({ value, onChange, allowUntimed = true, className }: TimeControlPickerProps) {
  const presets = allowUntimed ? TIME_PRESETS : TIME_PRESETS.filter((p) => p.timeControl !== null);
  return (
    <SetupRow
      label="Clock"
      className={className}
      hint={
        <InfoHint title="How the clock works" label="How the clock works">
          Each player gets their own time. "3+2" means 3 minutes each, plus 2 seconds added after every move. If your time runs out, you
          lose. 1 and 2 minutes are Bullet (super fast), 3 and 5 are Blitz (fast), 10 and 15 are Rapid (time to think), and No clock lets
          you take as long as you like.
        </InfoHint>
      }
    >
      <ToggleGroup
        type="single"
        aria-label="Time control"
        value={presetOf(value)?.id ?? ''}
        onValueChange={(id) => {
          const picked = presets.find((p) => p.id === id);
          if (picked) onChange(picked.timeControl);
        }}
        className="grid grid-cols-4 gap-x-2 gap-y-3 sm:flex sm:flex-wrap sm:gap-x-1.5"
      >
        {presets.map((p) => (
          <ToggleGroupItem
            key={p.id}
            value={p.id}
            aria-label={p.timeControl ? `${CATEGORY_LABEL[p.category]} ${describeTimeControl(p.timeControl)}` : 'No clock'}
            title={CATEGORY_LABEL[p.category]}
            className={cn(
              SETUP_CHOICE,
              'px-2 tabular-nums sm:min-w-12',
              p.timeControl && 'font-display text-base normal-case tracking-normal',
            )}
          >
            {p.timeControl ? describeTimeControl(p.timeControl) : 'No clock'}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </SetupRow>
  );
}
