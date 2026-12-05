import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { FourArmy, FourVariant } from '@rok/shared';
import { FourPieceArt } from '@/boards/FourPlayerBoard';
import { cn } from '@/lib/utils';
import { InfoHint } from '@/ui/kit/InfoHint';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { SETUP_CHOICE, SetupRow } from '../shared/SetupRow';
import { TimeControlPicker } from '../shared/TimeControlPicker';
import type { SetupFormProps } from '../types';

const VARIANTS: { value: FourVariant; label: MessageDescriptor; players: MessageDescriptor; kings: FourArmy[][] }[] = [
  {
    value: 'ffa',
    label: msg`Free for all`,
    players: msg`Most points wins. Play with 4, or with 3 for a 1v1v1: the empty seat's corner starts with no pieces.`,
    kings: [['red', 'blue', 'yellow', 'green']],
  },
  {
    value: 'teams',
    label: msg`Teams`,
    players: msg`Red + Yellow vs Blue + Green. Needs all 4 seats; partners sit across from each other.`,
    kings: [
      ['red', 'yellow'],
      ['blue', 'green'],
    ],
  },
];

/** Free-for-all or Teams, and the clock every player gets. */
export function FourPlayerSetup({ value, onChange }: SetupFormProps<'fourplayer'>) {
  const { t } = useLingui();
  const picked = VARIANTS.find((v) => v.value === value.variant);
  return (
    <div className="flex flex-col gap-3">
      <SetupRow
        label={t`Game type`}
        hint={
          <InfoHint title={msg`Free for all or Teams?`}>
            <p>
              <Trans>
                <b>Free for all:</b> everyone plays for themselves. Take pieces and checkmate players to score points. Most points at the
                end wins.
              </Trans>
            </p>
            <p className="mt-2">
              <Trans>
                <b>Teams:</b> Red and Yellow against Blue and Green. You can't take your partner. The first team to checkmate one opponent
                wins.
              </Trans>
            </p>
            <p className="mt-2">
              <Trans>
                <b>1v1v1:</b> three players in Free for all. Nobody sits in the fourth seat, so its corner is empty and turns skip it.
              </Trans>
            </p>
          </InfoHint>
        }
      >
        <div className="flex flex-col gap-1.5">
          <ToggleGroup
            type="single"
            aria-label={t`Game type`}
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
                {t(v.label)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <p className="text-xs font-semibold text-muted-foreground">{picked && t(picked.players)}</p>
        </div>
      </SetupRow>
      <TimeControlPicker value={value.timeControl} onChange={(timeControl) => onChange({ ...value, timeControl })} />
    </div>
  );
}
