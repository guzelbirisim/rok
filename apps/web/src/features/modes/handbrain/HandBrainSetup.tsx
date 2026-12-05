import { Trans } from '@lingui/react/macro';
import { TimeControlPicker } from '../shared/TimeControlPicker';
import type { SetupFormProps } from '../types';

/** One clock per team, plus a reminder of how a turn works. */
export function HandBrainSetup({ value, onChange }: SetupFormProps<'handbrain'>) {
  return (
    <div className="flex flex-col gap-2">
      <TimeControlPicker value={value.timeControl} onChange={(timeControl) => onChange({ ...value, timeControl })} />
      <p className="text-sm font-semibold text-muted-foreground">
        <Trans>The brain names a piece, the hand moves one of them. Each team shares one clock.</Trans>
      </p>
    </div>
  );
}
