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
  const secret = value === 'roll';
  const mutators = secret ? fallback : value;
  const variants = format === 'ffa' ? FFA_VARIANTS : CHAOS_VARIANTS;
  const draftBlocked = NO_DRAFT_VARIANTS.includes(mutators.variant);
  const on = SWITCHES.filter((s) => mutators[s]);

  return (
    <div className="flex flex-col gap-y-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
        <Button variant="accent" onClick={() => onChange(rollMutators(Math.random, format))}>
          <DicesIcon /> Roll the dice
        </Button>
        <Button variant={secret ? 'primary' : 'secondary'} aria-pressed={secret} onClick={() => onChange(secret ? fallback : 'roll')}>
          <EyeOffIcon /> {secret ? 'Secret roll on' : 'Secret roll'}
        </Button>
        <InfoHint title="Rolling">
          Roll the dice picks random rules you can still change. A secret roll stays hidden until the game starts.
        </InfoHint>
      </div>
      <fieldset disabled={secret} className={cn('flex min-w-0 flex-col gap-y-3', secret && 'opacity-45')}>
        <SetupRow
          label="Rules"
          hint={
            <InfoHint title={VARIANT_COPY[mutators.variant].name} label={`What is ${VARIANT_COPY[mutators.variant].name}?`}>
              {VARIANT_COPY[mutators.variant].text}
            </InfoHint>
          }
        >
          <ToggleGroup
            type="single"
            aria-label="Rule roulette"
            value={mutators.variant}
            onValueChange={(v) => {
              const variant = variants.find((x) => x === v);
              // Draft can't mix with some variants: picking one of those turns Draft off.
              if (variant) onChange({ ...mutators, variant, draft: mutators.draft && !NO_DRAFT_VARIANTS.includes(variant) });
            }}
            className={cn('grid gap-x-2 gap-y-3', format === 'ffa' ? 'grid-cols-2' : 'grid-cols-2 min-[420px]:grid-cols-4')}
          >
            {variants.map((variant) => (
              <ToggleGroupItem key={variant} value={variant} className={cn(SETUP_CHOICE, 'min-w-0 px-2 text-xs')}>
                <span className="truncate">{VARIANT_COPY[variant].name}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </SetupRow>
        <SetupRow
          label="Extras"
          hint={
            <InfoHint title="Extras" label="What are the extras?">
              <span className="flex flex-col gap-1.5">
                {SWITCHES.map((s) => (
                  <span key={s}>
                    <b className="text-foreground">{SWITCH_COPY[s].name}:</b> {SWITCH_COPY[s].text}
                  </span>
                ))}
                {draftBlocked && <span>Draft does not mix with {VARIANT_COPY[mutators.variant].name}.</span>}
              </span>
            </InfoHint>
          }
        >
          <ToggleGroup
            type="multiple"
            aria-label="Extras"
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
                {SWITCH_COPY[s].name}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </SetupRow>
      </fieldset>
    </div>
  );
}
