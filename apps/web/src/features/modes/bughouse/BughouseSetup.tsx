import { TimeControlPicker } from '../shared/TimeControlPicker';
import type { SetupFormProps } from '../types';

/** Bughouse always has a clock: everyone's time runs at once. */
export function BughouseSetup({ value, onChange }: SetupFormProps<'bughouse'>) {
  return (
    <div className="flex flex-col gap-2">
      <TimeControlPicker
        value={value.timeControl}
        allowUntimed={false}
        onChange={(timeControl) => timeControl && onChange({ ...value, timeControl })}
      />
      <p className="text-sm font-semibold text-muted-foreground">
        Four players on two boards. Each gets this much time, and all four clocks run at once.
      </p>
    </div>
  );
}
