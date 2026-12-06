import { Trans } from '@lingui/react/macro';
import { ArrowRight, RotateCcw } from 'lucide-react';
import { Button } from '@/ui/button';
import { HrefLink } from '@/ui/kit/HrefLink';
import { Panel } from '@/ui/kit/Panel';
import { Stars } from '@/ui/kit/Stars';
import type { LevelOutcome } from './useExerciseLevel';

/** End of a level: stars, the score, and Next level (after a pass) or Try again. */
export function LevelResult({
  skill,
  level,
  outcome,
  onRetry,
}: {
  skill: string;
  level: number;
  outcome: LevelOutcome;
  onRetry: () => void;
}) {
  const need = Math.ceil((outcome.total * 7) / 10);
  const { score, total } = outcome;
  const nextLevel = level + 1;
  return (
    <Panel glow={outcome.passed ? 'primary' : undefined} className="flex flex-col items-center gap-2 p-4 text-center">
      <span className="arcade-label text-xs text-muted-foreground">
        <Trans>Level {level}</Trans>
      </span>
      <Stars value={outcome.stars} size="lg" animate />
      <span className="arcade-title text-2xl">
        <Trans>
          {score} of {total}
        </Trans>
      </span>
      <p className="text-sm font-bold text-muted-foreground">
        {outcome.passed ? (
          level < 5 ? (
            <Trans>
              Level {level} done. On to level {nextLevel}?
            </Trans>
          ) : (
            <Trans>Level 5 done. Great work!</Trans>
          )
        ) : (
          <Trans>
            You need {need} of {total} to pass. Try a fresh set.
          </Trans>
        )}
      </p>
      <div className="flex w-full flex-col gap-4">
        {outcome.passed && level < 5 && (
          <Button asChild size="lg" className="h-auto min-h-14 w-full whitespace-normal py-2 text-balance">
            <HrefLink href={`/learn/skills/${skill}?level=${nextLevel}`}>
              <Trans>Next level</Trans> <ArrowRight />
            </HrefLink>
          </Button>
        )}
        <Button variant={outcome.passed ? 'secondary' : 'primary'} size={outcome.passed ? 'md' : 'lg'} onClick={onRetry} className="w-full">
          <RotateCcw /> {outcome.passed ? <Trans>Play again</Trans> : <Trans>Try again</Trans>}
        </Button>
      </div>
    </Panel>
  );
}
