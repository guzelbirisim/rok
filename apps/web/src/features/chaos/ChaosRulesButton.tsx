import type { ChaosMutators } from '@rok/shared';
import { HowToPlayButton } from '@/ui/kit/HelpSheet';
import { mutatorSteps } from './copy';
import { mutatorsLabel } from './labels';

/** "This game's rules": one step per mutator that is on, guests as tappable terms. */
export function ChaosRulesButton({ mutators, className }: { mutators: ChaosMutators; className?: string }) {
  return (
    <HowToPlayButton
      title={mutatorsLabel(mutators)}
      label="This game's rules"
      illustration="dizzyFace"
      intro="The rules for this game. Each one is explained below."
      steps={mutatorSteps(mutators)}
      className={className}
    />
  );
}
