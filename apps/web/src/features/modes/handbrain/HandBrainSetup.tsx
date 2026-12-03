import { Illustration } from '@/ui/kit/Illustration';
import { TimeControlPicker } from '../shared/TimeControlPicker';
import type { SetupFormProps } from '../types';

/** One clock per team, plus a two-step reminder of how a turn works. */
export function HandBrainSetup({ value, onChange }: SetupFormProps<'handbrain'>) {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2">
        <div className="flex items-center gap-2 rounded-2xl bg-(--tint)/15 p-2">
          <Illustration name="brain" className="size-10" />
          <span className="text-sm font-semibold">Brain picks a piece</span>
        </div>
        <div className="flex items-center gap-2 rounded-2xl bg-(--tint)/15 p-2">
          <Illustration name="raisedHand" className="size-10" />
          <span className="text-sm font-semibold">Hand moves it</span>
        </div>
      </div>
      <TimeControlPicker value={value.timeControl} onChange={(timeControl) => onChange({ ...value, timeControl })} />
    </div>
  );
}
