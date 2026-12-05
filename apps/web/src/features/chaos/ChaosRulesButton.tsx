import { msg } from '@lingui/core/macro';
import type { ChaosMutators } from '@rok/shared';
import { HowToPlayButton } from '@/ui/kit/HelpSheet';
import { mutatorSteps } from './copy';
import { mutatorsLabel } from './labels';

/** "This game's rules": one step per mutator that is on, guests as tappable terms. */
export function ChaosRulesButton({ mutators, className }: { mutators: ChaosMutators; className?: string }) {
  const rules = mutatorsLabel(mutators);
  return (
    <HowToPlayButton
      title={msg`Rules: ${rules}`}
      label={msg`This game's rules`}
      illustration="dizzyFace"
      intro={msg`The rules for this game. Each one is explained below.`}
      steps={mutatorSteps(mutators)}
      className={className}
    />
  );
}
