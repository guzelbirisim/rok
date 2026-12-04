import type { UnitProgressView } from '@rok/shared';
import { Check, Lock, Play, Trophy } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/ui/dialog';
import { HrefLink } from '@/ui/kit/HrefLink';
import { Stars } from '@/ui/kit/Stars';
import { lessonHref } from './links';

/** A unit's lessons: done ones can be replayed for more stars, the next one starts, the rest stay locked. */
export function UnitSheet({ unit, onClose }: { unit: UnitProgressView | null; onClose: () => void }) {
  return (
    <Dialog open={!!unit} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {unit && (
          <>
            <DialogHeader>
              <DialogTitle>{unit.title}</DialogTitle>
              <DialogDescription>
                {unit.done} of {unit.total} lessons done. Replay any finished lesson to earn more stars.
              </DialogDescription>
            </DialogHeader>
            <ol className="flex flex-col gap-2">
              {unit.lessons.map((lesson, i) => {
                const locked = lesson.state === 'locked';
                const row = (
                  <>
                    <span
                      className={cn(
                        'grid size-8 shrink-0 place-items-center rounded-[10px] border-2 border-ink [&_svg]:size-4',
                        lesson.state === 'done' ? 'bg-primary text-ink' : lesson.state === 'next' ? 'bg-accent text-ink' : 'bg-surface-2',
                      )}
                    >
                      {lesson.state === 'done' ? <Check /> : locked ? <Lock /> : lesson.checkpoint ? <Trophy /> : <Play />}
                    </span>
                    <span className="flex-1 font-extrabold">
                      <span className="sr-only">Lesson {i + 1}: </span>
                      {lesson.title}
                    </span>
                    {lesson.state === 'done' && <Stars value={lesson.stars} size="sm" />}
                  </>
                );
                const look = 'flex items-center gap-3 rounded-xl border-3 border-ink bg-card p-2.5';
                return (
                  <li key={lesson.id}>
                    {locked ? (
                      <div className={cn(look, 'text-muted-foreground opacity-75')}>{row}</div>
                    ) : (
                      <HrefLink
                        href={lessonHref(unit.id, lesson.id)}
                        className={cn(
                          look,
                          'outline-none transition-colors hover:bg-surface-2 focus-visible:ring-4 focus-visible:ring-ring/60',
                        )}
                      >
                        {row}
                      </HrefLink>
                    )}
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
