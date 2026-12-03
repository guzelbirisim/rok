import { TimeControlPicker } from '../shared/TimeControlPicker';
import type { SetupFormProps } from '../types';

/** Bughouse always has a clock: everyone's time runs at once. */
export function BughouseSetup({ value, onChange }: SetupFormProps<'bughouse'>) {
  return (
    <TimeControlPicker
      value={value.timeControl}
      allowUntimed={false}
      onChange={(timeControl) => timeControl && onChange({ ...value, timeControl })}
    />
  );
}
