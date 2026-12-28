import { Trans, useLingui } from '@lingui/react/macro';
import type { DailyHistoryDay } from '@rok/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { CalendarDays } from 'lucide-react';
import { useState } from 'react';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { Button } from '@/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/ui/dialog';
import { Stars } from '@/ui/kit/Stars';
import { questDayText } from '../profile/questGrid';

/** Quests the list shows at first, and adds each time. */
const PAGE = 30;

/** Every quest so far, newest first, each playable again. */
export function PastQuestsButton({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="quiet" size="sm" className={className}>
          <CalendarDays /> <Trans>Past quests</Trans>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            <Trans>Past quests</Trans>
          </DialogTitle>
          <DialogDescription>
            <Trans>Play any of them as practice. It doesn't count for stars or streaks.</Trans>
          </DialogDescription>
        </DialogHeader>
        <PastQuestsList onPick={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function PastQuestsList({ onPick }: { onPick: () => void }) {
  const { i18n } = useLingui();
  const trpc = useTRPC();
  const [shown, setShown] = useState(PAGE);
  // One more than shown: today comes first and isn't listed.
  const history = useQuery({ ...trpc.daily.history.queryOptions({ days: shown + 1 }), placeholderData: keepPreviousData });
  if (history.isError) return <p className="text-sm font-semibold">{errorMessage(history.error)}</p>;
  const days = history.data?.days.slice(1) ?? [];
  return (
    <div className="flex max-h-[60dvh] flex-col gap-3 overflow-y-auto overscroll-contain pr-1">
      {history.isSuccess && days.length === 0 && (
        <p className="py-4 text-center text-sm font-semibold text-muted-foreground">
          <Trans>Today's quest is the first one. Come back tomorrow!</Trans>
        </p>
      )}
      <ul className="flex flex-col">
        {days.map((day) => (
          <li key={day.number} className="flex min-h-12 items-center gap-3 border-ink border-t-2 py-2 first:border-t-0">
            <span className="flex w-20 shrink-0 flex-col">
              <span className="font-display text-lg leading-tight">#{day.number}</span>
              <span className="text-xs font-bold text-muted-foreground">
                {i18n.date(new Date(`${day.date}T00:00:00Z`), { day: 'numeric', month: 'short', timeZone: 'UTC' })}
              </span>
            </span>
            <span className="min-w-0 flex-1 text-sm font-bold text-muted-foreground">
              {day.state === 'won' ? <Stars value={day.stars ?? 0} size="sm" /> : questDayText(i18n, day)}
            </span>
            <PlayPastQuest day={day} onPick={onPick} />
          </li>
        ))}
      </ul>
      {/* The list ends at quest #1. */}
      {days.length === shown && (
        <Button variant="secondary" size="sm" className="self-center" onClick={() => setShown(shown + PAGE)} disabled={history.isFetching}>
          <Trans>Show older</Trans>
        </Button>
      )}
    </div>
  );
}

/** "Finish it" for a run that still counts, "Play" for the rest. */
export function PlayPastQuest({ day, onPick }: { day: DailyHistoryDay; onPick?: () => void }) {
  const { t } = useLingui();
  const number = day.number;
  const unfinished = day.state === 'playing';
  return (
    <Button asChild size="sm" variant={unfinished ? 'primary' : 'secondary'}>
      <Link
        to="/daily"
        search={{ quest: number }}
        onClick={onPick}
        aria-label={unfinished ? t`Finish quest ${number}` : t`Play quest ${number}`}
      >
        {unfinished ? <Trans>Finish it</Trans> : <Trans context="start a past quest">Play</Trans>}
      </Link>
    </Button>
  );
}
