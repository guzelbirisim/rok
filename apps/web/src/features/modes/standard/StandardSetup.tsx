import type { StandardConfig } from '@chessdc/shared';
import { ShuffleIcon } from 'lucide-react';
import { defaultPieces } from 'react-chessboard';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { TimeControlPicker } from '../shared/TimeControlPicker';
import type { SetupFormProps } from '../types';

const COLORS: { value: StandardConfig['color']; label: string; caption: string }[] = [
  { value: 'white', label: 'White', caption: 'You move first' },
  { value: 'random', label: 'Random', caption: 'Flip a coin' },
  { value: 'black', label: 'Black', caption: 'You move second' },
];

function ColorArt({ color }: { color: StandardConfig['color'] }) {
  if (color === 'random') {
    // Both kings side by side with the shuffle between them, so nothing overlaps.
    return (
      <span className="flex h-10 items-center">
        <span className="size-7 [&_svg]:size-full">{defaultPieces.wK?.()}</span>
        <ShuffleIcon className="size-4 shrink-0 opacity-80" aria-hidden />
        <span className="size-7 [&_svg]:size-full">{defaultPieces.bK?.()}</span>
      </span>
    );
  }
  return <span className="size-10 [&_svg]:size-full">{color === 'white' ? defaultPieces.wK?.() : defaultPieces.bK?.()}</span>;
}

/** Clock presets and which side you play. */
export function StandardSetup({ value, onChange }: SetupFormProps<'standard'>) {
  return (
    <div className="flex flex-col gap-4">
      <TimeControlPicker value={value.timeControl} onChange={(timeControl) => onChange({ ...value, timeControl })} />
      <div className="flex flex-col gap-2">
        <span className="font-display text-sm font-semibold text-muted-foreground">Your color</span>
        <ToggleGroup
          type="single"
          aria-label="Your color"
          value={value.color}
          onValueChange={(color) => {
            const picked = COLORS.find((c) => c.value === color);
            if (picked) onChange({ ...value, color: picked.value });
          }}
          className="grid grid-cols-3 gap-2"
        >
          {COLORS.map((c) => (
            <ToggleGroupItem key={c.value} value={c.value} className="h-auto flex-col gap-0.5 px-1 py-2 text-sm">
              <ColorArt color={c.value} />
              {c.label}
              <span className="text-[0.7rem] leading-tight font-semibold opacity-75">{c.caption}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
    </div>
  );
}
