import type { FourArmy, FourVariant } from '@rok/shared';
import { FourPieceArt } from '@/boards/FourPlayerBoard';
import { cn } from '@/lib/utils';
import { InfoHint } from '@/ui/kit/InfoHint';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { SETUP_CHOICE, SetupRow } from '../shared/SetupRow';
import { TimeControlPicker } from '../shared/TimeControlPicker';
import type { SetupFormProps } from '../types';

const VARIANTS: { value: FourVariant; label: string; players: string; kings: FourArmy[][] }[] = [
  {
    value: 'ffa',
    label: 'Free for all',
    players: 'Most points wins. Start with 3 or 4 players; an empty seat stays frozen and grey.',
    kings: [['red', 'blue', 'yellow', 'green']],
  },
  {
    value: 'teams',
    label: 'Teams',
    players: 'Red + Yellow vs Blue + Green. Needs all 4 seats; partners sit across from each other.',
    kings: [
      ['red', 'yellow'],
      ['blue', 'green'],
    ],
  },
];

/** Free-for-all or Teams, and the clock every player gets. */
export function FourPlayerSetup({ value, onChange }: SetupFormProps<'fourplayer'>) {
  return (
    <div className="flex flex-col gap-3">
      <SetupRow
        label="Game type"
        hint={
          <InfoHint title="Free for all or Teams?">
            <p>
              <b>Free for all:</b> everyone plays for themselves. Take pieces and checkmate players to score points. Most points at the end
              wins.
            </p>
            <p className="mt-2">
              <b>Teams:</b> Red and Yellow against Blue and Green. You can't take your partner. The first team to checkmate one opponent
              wins.
            </p>
          </InfoHint>
        }
      >
        <div className="flex flex-col gap-1.5">
          <ToggleGroup
            type="single"
            aria-label="Game type"
            value={value.variant}
            onValueChange={(variant) => {
              const picked = VARIANTS.find((v) => v.value === variant);
              if (picked) onChange({ ...value, variant: picked.value });
            }}
            className="grid grid-cols-2 gap-x-2 gap-y-3 sm:flex"
          >
            {VARIANTS.map((v) => (
              <ToggleGroupItem key={v.value} value={v.value} className={cn(SETUP_CHOICE, 'gap-2 px-2.5')}>
                <span className="flex items-center gap-1">
                  {v.kings.map((group) => (
                    <span key={group.join()} className="flex -space-x-2">
                      {group.map((army) => (
                        <span key={army} className="size-5">
                          <FourPieceArt army={army} type="k" />
                        </span>
                      ))}
                    </span>
                  ))}
                </span>
                {v.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <p className="text-xs font-semibold text-muted-foreground">{VARIANTS.find((v) => v.value === value.variant)?.players}</p>
        </div>
      </SetupRow>
      <TimeControlPicker value={value.timeControl} onChange={(timeControl) => onChange({ ...value, timeControl })} />
    </div>
  );
}
