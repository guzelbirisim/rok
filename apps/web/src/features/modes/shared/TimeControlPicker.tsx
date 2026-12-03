import type { TimeControl } from '@chessdc/shared';
import { FlameIcon, InfinityIcon, TimerIcon, ZapIcon } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { describeTimeControl, presetOf, TIME_PRESETS, type TimeCategory } from './timeControl';

const CATEGORY: Record<TimeCategory, { icon: ReactNode; color: string; label: string }> = {
  bullet: { icon: <ZapIcon />, color: 'var(--candy-yellow)', label: 'Bullet' },
  blitz: { icon: <FlameIcon />, color: 'var(--candy-orange)', label: 'Blitz' },
  rapid: { icon: <TimerIcon />, color: 'var(--candy-sky)', label: 'Rapid' },
  untimed: { icon: <InfinityIcon />, color: 'var(--candy-mint)', label: 'Chill' },
};

export interface TimeControlPickerProps {
  value: TimeControl | null;
  onChange: (tc: TimeControl | null) => void;
  /** Offer the "no clock" tile (default true). Modes that need a clock pass false; `onChange` then never gets null. */
  allowUntimed?: boolean;
  className?: string;
}

/** Chunky preset tiles for picking a clock, including "no clock". Reusable by any timed mode. */
export function TimeControlPicker({ value, onChange, allowUntimed = true, className }: TimeControlPickerProps) {
  const presets = allowUntimed ? TIME_PRESETS : TIME_PRESETS.filter((p) => p.timeControl !== null);
  return (
    <ToggleGroup
      type="single"
      aria-label="Time control"
      value={presetOf(value)?.id ?? ''}
      onValueChange={(id) => {
        const picked = presets.find((p) => p.id === id);
        if (picked) onChange(picked.timeControl);
      }}
      className={cn('grid grid-cols-4 gap-2', className)}
    >
      {presets.map((p) => {
        const meta = CATEGORY[p.category];
        return (
          <ToggleGroupItem
            key={p.id}
            value={p.id}
            aria-label={`${meta.label} ${describeTimeControl(p.timeControl)}`}
            style={{ '--cat': meta.color } as CSSProperties}
            className="group min-h-16 flex-col gap-0.5 px-1 py-2 data-[state=on]:bg-(--cat) data-[state=on]:text-zinc-900 data-[state=on]:[--press-edge:color-mix(in_oklab,var(--cat)_55%,black)]"
          >
            <span className="text-(--cat) group-data-[state=on]:text-zinc-900 [&_svg]:size-4!">{meta.icon}</span>
            <span className="font-display text-lg leading-none font-semibold tabular-nums">
              {p.timeControl ? describeTimeControl(p.timeControl) : '∞'}
            </span>
          </ToggleGroupItem>
        );
      })}
    </ToggleGroup>
  );
}
