import type { ChaosMutators } from '@rok/shared';
import { DicesIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Chip } from '@/ui/kit/Chip';
import { InfoHint } from '@/ui/kit/InfoHint';
import { GUEST_COPY, SWITCH_COPY, VARIANT_COPY } from './copy';

/** The game's mutators as chips, each with a "?" that explains it. `rolled`: they came from the dice. */
export function MutatorChips({ mutators, rolled, className }: { mutators: ChaosMutators; rolled?: boolean; className?: string }) {
  const variant = VARIANT_COPY[mutators.variant];
  return (
    <ul aria-label="Rules this game" className={cn('flex flex-wrap items-center gap-x-2.5 gap-y-1.5', className)}>
      {rolled && (
        <li>
          <Chip tint="star" title="Rolled with the dice">
            <DicesIcon aria-hidden /> <span className="sr-only">Rolled</span>
          </Chip>
        </li>
      )}
      <li className="flex items-center gap-1">
        <Chip tint="mint">{variant.name}</Chip>
        <InfoHint title={variant.name} label={`What is ${variant.name}?`} side="bottom">
          {variant.text}
        </InfoHint>
      </li>
      {(['guests', 'fog', 'draft'] as const)
        .filter((key) => mutators[key])
        .map((key) => (
          <li key={key} className="flex items-center gap-1">
            <Chip tint={key === 'guests' ? 'pink' : key === 'fog' ? 'grape' : 'orange'}>{SWITCH_COPY[key].name}</Chip>
            <InfoHint title={SWITCH_COPY[key].name} label={`What is ${SWITCH_COPY[key].name}?`} side="bottom">
              {SWITCH_COPY[key].text}
              {key === 'guests' && (
                <span className="mt-1.5 flex flex-col gap-1">
                  {Object.values(GUEST_COPY).map((g) => (
                    <span key={g.term}>
                      <b className="text-foreground">{g.name}:</b> {g.text}
                    </span>
                  ))}
                </span>
              )}
            </InfoHint>
          </li>
        ))}
    </ul>
  );
}
