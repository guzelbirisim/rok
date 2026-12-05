import { useLingui } from '@lingui/react/macro';
import { CHAOS_VARIANTS, type ChaosFormat, FFA_VARIANTS, NO_DRAFT_VARIANTS, rollMutators } from '@rok/rules/chaos';
import type { ChaosMutators } from '@rok/shared';
import { DicesIcon, EyeOffIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { InfoHint } from '@/ui/kit/InfoHint';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { SETUP_CHOICE, SetupRow } from '../modes/shared/SetupRow';
import { SWITCH_COPY, VARIANT_COPY } from './copy';

const SWITCHES = ['guests', 'fog', 'draft'] as const;
type Switch = (typeof SWITCHES)[number];

export interface MutatorPickerProps {
  format: ChaosFormat;
  value: ChaosMutators | 'roll';
  onChange: (value: ChaosMutators | 'roll') => void;
  /** Used when switching back from a secret roll. */
  fallback: ChaosMutators;
}

/**
 * Rule roulette plus the Guests, Fog and Draft switches, with "Roll the dice" to fill them at random
 * and a secret roll that the server makes when the game starts.
 */
export function MutatorPicker({ format, value, onChange, fallback }: MutatorPickerProps) {
  const { t } = useLingui();
  const secret = value === 'roll';
  const mutators = secret ? fallback : value;
  const variants = format === 'ffa' ? FFA_VARIANTS : CHAOS_VARIANTS;
  const draftBlocked = NO_DRAFT_VARIANTS.includes(mutators.variant);
  const on = SWITCHES.filter((s) => mutators[s]);
  const variant = VARIANT_COPY[mutators.variant];
  const variantName = t(variant.name);

  return (
    <div className="flex flex-col gap-y-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
        <Button variant="accent" onClick={() => onChange(rollMutators(Math.random, format))}>
          <DicesIcon /> {t`Roll the dice`}
        </Button>
        <Button variant={secret ? 'primary' : 'secondary'} aria-pressed={secret} onClick={() => onChange(secret ? fallback : 'roll')}>
          <EyeOffIcon /> {secret ? t`Secret roll on` : t`Secret roll`}
        </Button>
        <InfoHint title={t`Rolling`}>
          {t`Roll the dice picks random rules you can still change. A secret roll stays hidden until the game starts.`}
        </InfoHint>
      </div>
      <fieldset disabled={secret} className={cn('flex min-w-0 flex-col gap-y-3', secret && 'opacity-45')}>
        <SetupRow
          label={t`Rules`}
          hint={
            <InfoHint title={variant.name} label={t`What is ${variantName}?`}>
              {t(variant.text)}
            </InfoHint>
          }
        >
          <ToggleGroup
            type="single"
            aria-label={t`Rule roulette`}
            value={mutators.variant}
            onValueChange={(v) => {
              const picked = variants.find((x) => x === v);
              // Draft can't mix with some variants: picking one of those turns Draft off.
              if (picked) onChange({ ...mutators, variant: picked, draft: mutators.draft && !NO_DRAFT_VARIANTS.includes(picked) });
            }}
            className={cn('grid gap-x-2 gap-y-3', format === 'ffa' ? 'grid-cols-2' : 'grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))]')}
          >
            {variants.map((v) => (
              <ToggleGroupItem key={v} value={v} className={cn(SETUP_CHOICE, 'min-w-0 px-2 text-xs')}>
                <span className="text-center leading-tight text-balance">{t(VARIANT_COPY[v].name)}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </SetupRow>
        <SetupRow
          label={t`Extras`}
          hint={
            <InfoHint title={t`Extras`} label={t`What are the extras?`}>
              <span className="flex flex-col gap-1.5">
                {SWITCHES.map((s) => (
                  <span key={s}>
                    <b className="text-foreground">{t(SWITCH_COPY[s].name)}:</b> {t(SWITCH_COPY[s].text)}
                  </span>
                ))}
                {draftBlocked && <span>{t`Draft does not mix with ${variantName}.`}</span>}
              </span>
            </InfoHint>
          }
        >
          <ToggleGroup
            type="multiple"
            aria-label={t`Extras`}
            value={on}
            onValueChange={(picked: string[]) => {
              const has = (s: Switch) => picked.includes(s);
              onChange({ ...mutators, guests: has('guests'), fog: has('fog'), draft: has('draft') && !draftBlocked });
            }}
            className="grid grid-cols-3 gap-x-2 gap-y-3"
          >
            {SWITCHES.map((s) => (
              <ToggleGroupItem
                key={s}
                value={s}
                disabled={s === 'draft' && draftBlocked}
                className={cn(SETUP_CHOICE, 'min-w-0 px-2 text-xs')}
              >
                {t(SWITCH_COPY[s].name)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </SetupRow>
      </fieldset>
    </div>
  );
}
