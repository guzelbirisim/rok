import type { StandardConfig } from '@chessdc/shared';
import { ShuffleIcon } from 'lucide-react';
import { defaultPieces } from 'react-chessboard';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { TimeControlPicker } from '../shared/TimeControlPicker';
import type { SetupFormProps } from '../types';

const COLORS: { value: StandardConfig['color']; label: string }[] = [
  { value: 'white', label: 'White' },
  { value: 'random', label: 'Random' },
  { value: 'black', label: 'Black' },
];

function ColorArt({ color }: { color: StandardConfig['color'] }) {
  if (color === 'random') {
    return (
      <span className="relative grid size-10 place-items-center">
        <span className="absolute top-0 left-0 size-7">{defaultPieces.wK?.()}</span>
        <span className="absolute right-0 bottom-0 size-7">{defaultPieces.bK?.()}</span>
        <ShuffleIcon className="relative size-4 rounded-full bg-background/80 p-0.5" aria-hidden />
      </span>
    );
  }
  return <span className="size-10">{color === 'white' ? defaultPieces.wK?.() : defaultPieces.bK?.()}</span>;
}

/** Clock presets and which side you play. */
export function StandardSetup({ value, onChange }: SetupFormProps<'standard'>) {
  return (
    <div className="flex flex-col gap-4">
      <TimeControlPicker value={value.timeControl} onChange={(timeControl) => onChange({ ...value, timeControl })} />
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
          <ToggleGroupItem key={c.value} value={c.value} className="h-auto flex-col gap-1 px-2 py-2 text-sm">
            <ColorArt color={c.value} />
            {c.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}
