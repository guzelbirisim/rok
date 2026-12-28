import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { Flame, Target, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/ui/button';
import { Panel } from '@/ui/kit/Panel';
import { type Tint, tintStyle } from '@/ui/kit/tints';

const STEPS: { n: number; tint: Tint; icon: ReactNode; title: MessageDescriptor; text: MessageDescriptor }[] = [
  {
    n: 1,
    tint: 'green',
    icon: <Users />,
    title: msg`One quest, the whole server`,
    text: msg`Everyone here gets the same position. A new one drops at midnight UTC.`,
  },
  {
    n: 2,
    tint: 'sky',
    icon: <Target />,
    title: msg`Checkmate the bot`,
    text: msg`You start ahead, and the bot never gives up. Play accurately for three stars.`,
  },
  {
    n: 3,
    tint: 'orange',
    icon: <Flame />,
    title: msg`Keep the streak alive`,
    text: msg`Play the quest every day, win or lose. Your friends see your result once they play.`,
  },
];

/** Canvas 02: the first visit explains the daily quest in three steps. */
export function QuestWelcome({ cleared, onGo }: { cleared: string | null; onGo: () => void }) {
  const { t } = useLingui();
  return (
    <Panel className="mx-auto mt-2 flex w-full max-w-4xl flex-col items-center gap-4 p-4 text-center md:mt-8 md:gap-5 md:p-8">
      <div className="flex flex-col gap-1">
        <span className="arcade-label text-sm text-accent">
          <Trans>Welcome to Rok</Trans>
        </span>
        <h1 className="arcade-title text-2xl md:text-5xl">
          <Trans>A chess quest every day</Trans>
        </h1>
      </div>
      <ol className="grid w-full gap-4 text-left md:grid-cols-3">
        {STEPS.map((s) => (
          <li
            key={s.n}
            style={tintStyle(s.tint)}
            className="relative flex flex-col gap-1 rounded-[14px] border-3 border-ink bg-muted p-3 pt-4 md:gap-1.5 md:p-4 md:pt-5"
          >
            <span className="absolute -top-3 left-4 grid size-8 place-items-center rounded-[9px] border-3 border-ink bg-(--tint) font-display text-ink">
              {s.n}
            </span>
            <span aria-hidden className="absolute top-3 right-3 text-(--tint) md:static md:self-end [&_svg]:size-6">
              {s.icon}
            </span>
            <h2 className="pr-8 font-display text-base leading-tight md:pr-0 md:text-lg">{t(s.title)}</h2>
            <p className="text-sm font-semibold text-muted-foreground">{t(s.text)}</p>
          </li>
        ))}
      </ol>
      <Button size="lg" onClick={onGo}>
        <Trans>Let's go</Trans>
      </Button>
      {cleared && <p className="text-sm font-bold text-muted-foreground">{cleared}</p>}
    </Panel>
  );
}
