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
  return (
    <Panel glow={outcome.passed ? 'primary' : undefined} className="flex flex-col items-center gap-2 p-4 text-center">
      <span className="arcade-label text-xs text-muted-foreground">Level {level}</span>
      <Stars value={outcome.stars} size="lg" animate />
      <span className="arcade-title text-2xl">
        {outcome.score} of {outcome.total}
      </span>
      <p className="text-sm font-bold text-muted-foreground">
        {outcome.passed
          ? level < 5
            ? `Level ${level} done. Level ${level + 1} is open.`
            : 'Every level done. Great work!'
          : `You need ${need} of ${outcome.total} to pass. Try a fresh set.`}
      </p>
      <div className="flex w-full flex-col gap-4">
        {outcome.passed && level < 5 && (
          <Button asChild size="lg" className="w-full">
            <HrefLink href={`/learn/skills/${skill}?level=${level + 1}`}>
              Next level <ArrowRight />
            </HrefLink>
          </Button>
        )}
        <Button variant={outcome.passed ? 'secondary' : 'primary'} size={outcome.passed ? 'md' : 'lg'} onClick={onRetry} className="w-full">
          <RotateCcw /> {outcome.passed ? 'Play again' : 'Try again'}
        </Button>
      </div>
    </Panel>
  );
}
