import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { StandardConfig } from '@rok/shared';
import { ShuffleIcon } from 'lucide-react';
import { defaultPieces } from 'react-chessboard';
import { cn } from '@/lib/utils';
import { InfoHint } from '@/ui/kit/InfoHint';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { SETUP_CHOICE, SetupRow } from '../shared/SetupRow';
import { TimeControlPicker } from '../shared/TimeControlPicker';
import type { SetupFormProps } from '../types';

const COLORS: { value: StandardConfig['color']; label: MessageDescriptor; caption: MessageDescriptor }[] = [
  { value: 'white', label: msg`White`, caption: msg`You move first` },
  { value: 'random', label: msg`Random`, caption: msg`Flip a coin` },
  { value: 'black', label: msg`Black`, caption: msg`You move second` },
];

function ColorArt({ color }: { color: StandardConfig['color'] }) {
  if (color === 'random') {
    // Three equal cells on a phone leave no room for the icon beside a long label ("Rastgele").
    return <ShuffleIcon className="hidden size-5! shrink-0 @[25rem]:block" aria-hidden />;
  }
  return <span className="size-6 [&_svg]:size-full">{color === 'white' ? defaultPieces.wK?.() : defaultPieces.bK?.()}</span>;
}

/** Clock presets, which side you play and whether it counts for your rating. */
export function StandardSetup({ value, onChange }: SetupFormProps<'standard'>) {
  const { t } = useLingui();
  return (
    <div className="flex flex-col gap-3">
      <TimeControlPicker value={value.timeControl} onChange={(timeControl) => onChange({ ...value, timeControl })} />
      <SetupRow label={t`Your color`}>
        <ToggleGroup
          type="single"
          aria-label={t`Your color`}
          value={value.color}
          onValueChange={(color) => {
            const picked = COLORS.find((c) => c.value === color);
            if (picked) onChange({ ...value, color: picked.value });
          }}
          className="@container grid grid-cols-3 gap-x-2 gap-y-3 sm:flex"
        >
          {COLORS.map((c) => (
            <ToggleGroupItem key={c.value} value={c.value} title={t(c.caption)} className={cn(SETUP_CHOICE, 'gap-1.5 px-2.5')}>
              <ColorArt color={c.value} />
              {t(c.label)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </SetupRow>
      <SetupRow
        label={t`Rating`}
        hint={
          <InfoHint title={msg`Rated or casual?`} label={msg`Rated or casual?`}>
            <Trans>
              A rated game moves both players' ratings: up for a win, down for a loss, more when the other player is stronger. Bullet, Blitz
              and Rapid each have their own rating. There are no takebacks, and a game without a clock is always casual.
            </Trans>
          </InfoHint>
        }
      >
        <ToggleGroup
          type="single"
          aria-label={t`Rating`}
          value={value.rated && value.timeControl ? 'rated' : 'casual'}
          onValueChange={(pick) => {
            if (pick) onChange({ ...value, rated: pick === 'rated' });
          }}
          className="grid grid-cols-2 gap-x-2 gap-y-3 sm:flex"
        >
          <ToggleGroupItem value="rated" disabled={!value.timeControl} className={SETUP_CHOICE}>
            <Trans>Rated</Trans>
          </ToggleGroupItem>
          <ToggleGroupItem value="casual" className={SETUP_CHOICE}>
            <Trans context="not rated">Casual</Trans>
          </ToggleGroupItem>
        </ToggleGroup>
      </SetupRow>
    </div>
  );
}
