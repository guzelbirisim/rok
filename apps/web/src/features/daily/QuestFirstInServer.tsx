import { Trans, useLingui } from '@lingui/react/macro';
import { Flame } from 'lucide-react';
import { Chip } from '@/ui/kit/Chip';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { StartButton } from './QuestBefore';
import { PanelLabel } from './QuestParts';

/** Canvas 37: nobody in this Discord server has played a quest yet. */
export function QuestFirstInServer({ number, starting, onStart }: { number: number; starting: boolean; onStart: () => void }) {
  const { t } = useLingui();
  return (
    <div className="grid items-center gap-8 py-4 md:min-h-[calc(100dvh-var(--shell-top,84px)-4rem)] md:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
      <div className="flex flex-col items-start gap-4">
        <Chip tint="pink">
          <Trans>New here</Trans>
        </Chip>
        <h1 className="arcade-title text-3xl md:text-5xl">
          <Trans>Be the first in this server</Trans>
        </h1>
        <p className="max-w-lg font-semibold text-muted-foreground">
          <Trans>Nobody here has played a Rok quest yet. Play today's to start the server streak and take the top spot.</Trans>
        </p>
        <StartButton number={number} starting={starting} onStart={onStart} label={t`Start quest #${number}`} />
      </div>
      <Panel className="flex flex-col gap-3 p-5">
        <PanelLabel>
          <Trans>Today in this server</Trans>
        </PanelLabel>
        {[1, 2, 3].map((n) => (
          <div key={n} className="flex items-center gap-3 rounded-[12px] border-2 border-dashed border-surface-3 p-3">
            <span className="w-4 font-display text-lg text-surface-3">{n}</span>
            <span className="size-8 rounded-[9px] bg-muted" />
            <span className="h-3 flex-1 rounded-full bg-muted" />
          </div>
        ))}
        <p className="flex items-center gap-2 text-sm font-bold text-muted-foreground">
          <Flame className="size-5 shrink-0 fill-surface-3 text-muted-foreground" aria-hidden />
          <Trans>Server streak: 0 days. Yours could be day 1.</Trans>
          <InfoHint title={t`Server streak`}>
            <Trans>Days in a row on which someone in this server played the quest, win or lose.</Trans>
          </InfoHint>
        </p>
      </Panel>
    </div>
  );
}
