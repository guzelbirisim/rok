import type { FourArmy, FourVariant } from '@chessdc/shared';
import { FourPieceArt } from '@/boards/FourPlayerBoard';
import { InfoHint } from '@/ui/kit';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { TimeControlPicker } from '../shared/TimeControlPicker';
import type { SetupFormProps } from '../types';

const VARIANTS: { value: FourVariant; label: string; blurb: string; players: string; kings: FourArmy[][] }[] = [
  {
    value: 'ffa',
    label: 'Free for all',
    blurb: 'Most points wins',
    players: 'Start with 3 or 4 players. An empty seat stays frozen and grey.',
    kings: [['red', 'blue', 'yellow', 'green']],
  },
  {
    value: 'teams',
    label: 'Teams',
    blurb: 'Red + Yellow vs Blue + Green',
    players: 'Needs all 4 seats filled. Partners sit across from each other.',
    kings: [
      ['red', 'yellow'],
      ['blue', 'green'],
    ],
  },
];

/** Free-for-all or Teams, and the clock every player gets. */
export function FourPlayerSetup({ value, onChange }: SetupFormProps<'fourplayer'>) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-1.5">
          <span className="font-display text-sm font-semibold text-muted-foreground">Game type</span>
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
        </div>
        <ToggleGroup
          type="single"
          aria-label="Game type"
          value={value.variant}
          onValueChange={(variant) => {
            const picked = VARIANTS.find((v) => v.value === variant);
            if (picked) onChange({ ...value, variant: picked.value });
          }}
          className="grid grid-cols-2 gap-2"
        >
          {VARIANTS.map((v) => (
            <ToggleGroupItem key={v.value} value={v.value} className="h-auto flex-col gap-1 px-2 py-2 text-sm">
              <span className="flex items-center gap-2">
                {v.kings.map((group) => (
                  <span key={group.join()} className="flex -space-x-2.5 rounded-xl bg-background/30 px-1">
                    {group.map((army) => (
                      <span key={army} className="size-7">
                        <FourPieceArt army={army} type="k" />
                      </span>
                    ))}
                  </span>
                ))}
              </span>
              <span className="font-display font-semibold">{v.label}</span>
              <span className="text-xs opacity-75">{v.blurb}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <p className="text-xs text-muted-foreground">{VARIANTS.find((v) => v.value === value.variant)?.players}</p>
      </div>
      <TimeControlPicker value={value.timeControl} onChange={(timeControl) => onChange({ ...value, timeControl })} />
    </div>
  );
}
