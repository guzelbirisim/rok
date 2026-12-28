import { Trans, useLingui } from '@lingui/react/macro';
import type { DailyLeaderboard, DailyToday } from '@rok/shared';
import { LogIn, Play } from 'lucide-react';
import { Board8 } from '@/boards/Board8';
import { EngineCredit } from '@/lib/engine/EngineCredit';
import { levelName, levelStrength } from '@/lib/engine/levels';
import { RobotAvatar } from '@/lib/engine/RobotAvatar';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { Panel } from '@/ui/kit/Panel';
import { Stars } from '@/ui/kit/Stars';
import { materialEdgeText } from './material';
import { NextIn } from './NextIn';
import { PastQuestsButton } from './PastQuestsDialog';
import { BotCard, GoalsPanel, PartyChips, PartyPanel } from './QuestParts';
import { NO_PARTY, partyCounts, partyRows } from './quest';

interface Props {
  today: DailyToday;
  board: DailyLeaderboard | undefined;
  /** When the next quest starts (absolute ms). */
  nextAt: number;
  starting: boolean;
  onStart: () => void;
}

/** Canvas 01 and 27: today's quest before you play. */
export function QuestBefore({ today, board, nextAt, starting, onStart }: Props) {
  const { t, i18n } = useLingui();
  const me = useSession((s) => s.user);
  const wide = useMediaQuery('(min-width: 768px)');
  const short = useMediaQuery('(max-height: 639px)');
  const rows = board ? partyRows(board, me?.id ?? null) : [];
  const counts = board ? partyCounts(board, me?.id ?? null) : NO_PARTY;
  // Everything stacked around the board: the top bar, the title, the start button and gaps.
  const reserve = wide ? (short ? 56 + 215 : 84 + 215) : 450;
  const number = today.number;
  const name = t(levelName(today.level));
  const edge = materialEdgeText(i18n, today.fen, today.color);

  const title = (
    <div className="flex flex-col items-center gap-1 text-center">
      <span className="arcade-label text-sm text-muted-foreground">
        <Trans>Daily quest #{number}</Trans>
      </span>
      <h1 className="arcade-title text-3xl md:text-4xl">
        <Trans>Topple the bot</Trans>
      </h1>
    </div>
  );
  const board8 = <Board8 fen={today.fen} orientation={today.color} sounds={false} reserve={reserve} />;
  const start = <StartButton number={today.number} starting={starting} onStart={onStart} />;

  if (!wide) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col gap-3">
        {title}
        {board8}
        <Panel className="flex items-center gap-3 p-3">
          <RobotAvatar level={today.level} size="sm" />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="arcade-label truncate text-foreground">
              <Trans>{name} bot</Trans>
            </span>
            <span className="text-xs leading-snug font-bold text-muted-foreground">{edge}</span>
          </div>
          <Stars value={3} size="sm" />
        </Panel>
        <div className="flex min-h-9 items-center justify-between gap-2">
          <PartyChips rows={rows} counts={counts} />
          {me && <PastQuestsButton className="ml-auto" />}
        </div>
        {start}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[minmax(12rem,15rem)_minmax(0,1fr)_minmax(12rem,15rem)] items-center gap-6">
      <PartyPanel rows={rows} counts={counts} revealed={board?.revealed ?? false} />
      <div className="flex min-w-0 flex-col items-center gap-4">
        {title}
        {board8}
        {start}
      </div>
      <div className="flex flex-col gap-4">
        <BotCard level={today.level} line={t(levelStrength(today.level))} caption={t`Your head start: ${edge}`} />
        <GoalsPanel />
        <NextIn at={nextAt} className="text-center" />
        {me && <PastQuestsButton className="self-center" />}
        <EngineCredit />
      </div>
    </div>
  );
}

/** Start quest, or sign in first. */
export function StartButton({
  number,
  starting,
  onStart,
  label,
}: {
  number: number;
  starting: boolean;
  onStart: () => void;
  label?: string;
}) {
  const { t } = useLingui();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const signIn = useSession((s) => s.signIn);
  if (!signedIn) {
    return (
      <Button size="lg" variant="discord" className="w-full max-w-xs" onClick={() => signIn()}>
        <LogIn /> <Trans>Sign in to play</Trans>
      </Button>
    );
  }
  return (
    <Button size="lg" className="w-full max-w-xs" onClick={onStart} disabled={starting} aria-label={t`Start quest ${number}`}>
      <Play className="fill-current" /> {starting ? <Trans>Starting...</Trans> : (label ?? <Trans>Start quest</Trans>)}
    </Button>
  );
}
