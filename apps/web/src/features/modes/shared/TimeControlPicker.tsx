import type { TimeControl } from '@chessdc/shared';
import { FlameIcon, InfinityIcon, TimerIcon, ZapIcon } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { InfoHint } from '@/ui/kit/InfoHint';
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
    <div className={cn('flex flex-col gap-2', className)}>
      <span className="flex items-center gap-1.5 font-display text-sm font-semibold text-muted-foreground">
        Clock
        <InfoHint title="How the clock works" label="How the clock works">
          Each player gets their own time. "3+2" means 3 minutes each, plus 2 seconds added after every move. If your time runs out, you
          lose. Bullet is super fast, Blitz is fast, Rapid gives you time to think, and No clock lets you take as long as you like.
        </InfoHint>
      </span>
      <ToggleGroup
        type="single"
        aria-label="Time control"
        value={presetOf(value)?.id ?? ''}
        onValueChange={(id) => {
          const picked = presets.find((p) => p.id === id);
          if (picked) onChange(picked.timeControl);
        }}
        className="grid grid-cols-4 gap-2"
      >
        {presets.map((p) => {
          const meta = CATEGORY[p.category];
          return (
            <ToggleGroupItem
              key={p.id}
              value={p.id}
              aria-label={p.timeControl ? `${meta.label} ${describeTimeControl(p.timeControl)}` : 'No clock'}
              style={{ '--cat': meta.color } as CSSProperties}
              className="group min-h-16 flex-col gap-0.5 px-1 py-2 data-[state=on]:bg-(--cat) data-[state=on]:text-zinc-900 data-[state=on]:[--press-edge:color-mix(in_oklab,var(--cat)_55%,black)]"
            >
              <span className="flex items-center gap-1 text-[0.7rem] leading-none font-bold text-(--cat) uppercase group-data-[state=on]:text-zinc-900 [&_svg]:size-3.5!">
                {meta.icon}
                {meta.label}
              </span>
              <span className="font-display text-lg leading-none font-semibold tabular-nums">
                {p.timeControl ? describeTimeControl(p.timeControl) : <span className="text-base">No clock</span>}
              </span>
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>
    </div>
  );
}
