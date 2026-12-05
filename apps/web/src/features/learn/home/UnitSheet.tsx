import { Trans } from '@lingui/react/macro';
import type { UnitProgressView } from '@rok/shared';
import { Check, Play, Trophy } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/ui/dialog';
import { HrefLink } from '@/ui/kit/HrefLink';
import { Stars } from '@/ui/kit/Stars';
import { lessonHref } from './links';

/** A unit's lessons, all open: done ones can be replayed for more stars, the recommended one is marked. */
export function UnitSheet({ unit, onClose }: { unit: UnitProgressView | null; onClose: () => void }) {
  return (
    <Dialog open={!!unit} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {unit && (
          <>
            <DialogHeader>
              <DialogTitle>{unit.title}</DialogTitle>
              <DialogDescription>
                <UnitDone done={unit.done} total={unit.total} />
              </DialogDescription>
            </DialogHeader>
            <ol className="flex flex-col gap-2">
              {unit.lessons.map((lesson, i) => {
                const next = lesson.state === 'next';
                const row = (
                  <>
                    <span
                      className={cn(
                        'grid size-8 shrink-0 place-items-center rounded-[10px] border-2 border-ink [&_svg]:size-4',
                        lesson.state === 'done' ? 'bg-primary text-ink' : lesson.state === 'next' ? 'bg-accent text-ink' : 'bg-surface-2',
                      )}
                    >
                      {lesson.state === 'done' ? <Check /> : lesson.checkpoint ? <Trophy /> : <Play />}
                    </span>
                    <span className="flex-1 font-extrabold">
                      <LessonNumber n={i + 1} />
                      {lesson.title}
                    </span>
                    {lesson.state === 'done' && <Stars value={lesson.stars} size="sm" />}
                    {next && (
                      <span className="arcade-label shrink-0 text-[11px] text-accent">
                        <Trans>Start here</Trans>
                      </span>
                    )}
                  </>
                );
                const look = 'flex items-center gap-3 rounded-xl border-3 border-ink bg-card p-2.5';
                return (
                  <li key={lesson.id}>
                    <HrefLink
                      href={lessonHref(unit.id, lesson.id)}
                      className={cn(
                        look,
                        'outline-none transition-colors hover:bg-surface-2 focus-visible:ring-4 focus-visible:ring-ring/60',
                      )}
                    >
                      {row}
                    </HrefLink>
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function UnitDone({ done, total }: { done: number; total: number }) {
  return (
    <Trans>
      {done} of {total} lessons done. Start anywhere, and replay any lesson to earn more stars.
    </Trans>
  );
}

function LessonNumber({ n }: { n: number }) {
  return (
    <span className="sr-only">
      <Trans>Lesson {n}:</Trans>{' '}
    </span>
  );
}
