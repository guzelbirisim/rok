import type { StandardConfig } from '@rok/shared';
import { ShuffleIcon } from 'lucide-react';
import { defaultPieces } from 'react-chessboard';
import { cn } from '@/lib/utils';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { SETUP_CHOICE, SetupRow } from '../shared/SetupRow';
import { TimeControlPicker } from '../shared/TimeControlPicker';
import type { SetupFormProps } from '../types';

const COLORS: { value: StandardConfig['color']; label: string; caption: string }[] = [
  { value: 'white', label: 'White', caption: 'You move first' },
  { value: 'random', label: 'Random', caption: 'Flip a coin' },
  { value: 'black', label: 'Black', caption: 'You move second' },
];

function ColorArt({ color }: { color: StandardConfig['color'] }) {
  if (color === 'random') {
    return <ShuffleIcon className="size-5! shrink-0" aria-hidden />;
  }
  return <span className="size-6 [&_svg]:size-full">{color === 'white' ? defaultPieces.wK?.() : defaultPieces.bK?.()}</span>;
}

/** Clock presets and which side you play. */
export function StandardSetup({ value, onChange }: SetupFormProps<'standard'>) {
  return (
    <div className="flex flex-col gap-3">
      <TimeControlPicker value={value.timeControl} onChange={(timeControl) => onChange({ ...value, timeControl })} />
      <SetupRow label="Your color">
        <ToggleGroup
          type="single"
          aria-label="Your color"
          value={value.color}
          onValueChange={(color) => {
            const picked = COLORS.find((c) => c.value === color);
            if (picked) onChange({ ...value, color: picked.value });
          }}
          className="grid grid-cols-3 gap-x-2 gap-y-3 sm:flex"
        >
          {COLORS.map((c) => (
            <ToggleGroupItem key={c.value} value={c.value} title={c.caption} className={cn(SETUP_CHOICE, 'gap-1.5 px-2.5')}>
              <ColorArt color={c.value} />
              {c.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </SetupRow>
    </div>
  );
}
