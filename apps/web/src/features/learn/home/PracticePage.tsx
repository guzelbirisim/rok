import type { LearnOverview, PracticeToolId } from '@rok/shared';
import { BookOpen, Crown, Lock, Puzzle, Swords, TrendingUp } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Chip } from '@/ui/kit/Chip';
import { HrefLink } from '@/ui/kit/HrefLink';
import { IconBadge } from '@/ui/kit/IconBadge';
import { InfoHint } from '@/ui/kit/InfoHint';
import type { Tint } from '@/ui/kit/tints';
import { LearnHome } from './LearnHome';
import { PRACTICE } from './links';

const LOOK: Record<PracticeToolId, { icon: ReactNode; tint: Tint }> = {
  puzzles: { icon: <Puzzle />, tint: 'sky' },
  drills: { icon: <Crown />, tint: 'orange' },
  training: { icon: <Swords />, tint: 'green' },
  'weak-spots': { icon: <TrendingUp />, tint: 'pink' },
  openings: { icon: <BookOpen />, tint: 'yellow' },
};

/** Practice tools: puzzles, the endgame drill, a training game, weak spots and openings. */
export function PracticePage() {
  return (
    <LearnHome tab="practice" title="Practice" actions={(o) => <PuzzleLevel overview={o} />}>
      {(o) => (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {o.practice.tools.map((tool) => (
            <li key={tool.id}>
              <ToolCard id={tool.id} open={tool.open} note={tool.note} />
            </li>
          ))}
        </ul>
      )}
    </LearnHome>
  );
}

function PuzzleLevel({ overview }: { overview: LearnOverview }) {
  return (
    <span className="flex items-center gap-2">
      <Chip tint="sky">Puzzle level {overview.practice.puzzleLevel}</Chip>
      <InfoHint title="Puzzle level">Solve puzzles to raise it, miss them and it drops. Everyone starts at 600.</InfoHint>
    </span>
  );
}

function ToolCard({ id, open, note }: { id: PracticeToolId; open: boolean; note: string | null }) {
  const info = PRACTICE[id];
  const look = LOOK[id];
  const body = (
    <>
      <IconBadge icon={open ? look.icon : <Lock />} tint={open ? look.tint : 'grape'} />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="arcade-label text-base">{info.title}</span>
        <span className="text-[13px] leading-snug font-bold text-muted-foreground">{info.text}</span>
        {note && <Chip className="mt-1">{note}</Chip>}
      </span>
    </>
  );
  const card = 'arcade-panel flex h-full items-start gap-3 p-3.5';
  if (!open)
    return (
      <div className={cn(card, 'opacity-70')}>
        {body}
        <span className="sr-only">Locked</span>
      </div>
    );
  return (
    <HrefLink href={info.href} className={cn(card, 'press-3d outline-none focus-visible:ring-4 focus-visible:ring-ring/60')}>
      {body}
    </HrefLink>
  );
}
