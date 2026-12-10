import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { DailyAttemptView, DailyLeaderboard } from '@rok/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowRight, Flame, Image, RotateCcw, Send, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { burstConfetti } from '@/lib/confetti';
import { canSharePictures, discordAccessToken, discordRoom, loadDiscordSdk } from '@/lib/discord';
import { sharePicture } from '@/lib/sharePicture';
import { playSound } from '@/lib/sound';
import { track } from '@/lib/telemetry';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/ui/dialog';
import { InfoHint } from '@/ui/kit';
import { MoveTiles } from '@/ui/kit/MoveTiles';
import { Panel } from '@/ui/kit/Panel';
import { Stars } from '@/ui/kit/Stars';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { CommunityInvite } from '../community/CommunityInvite';
import { endingText, formatDuration, shareLine } from './daily';
import { NextIn } from './NextIn';
import { PanelLabel } from './QuestParts';
import { podium, podiumFooter } from './quest';
import { ShareButton } from './ShareButton';

interface Props {
  attempt: DailyAttemptView;
  /** Your day streak now. */
  streak: number;
  board: DailyLeaderboard | undefined;
  /** When the next quest starts (absolute ms). */
  nextAt: number;
  /** Finished just now: play the stars, the jingle and the streak bump. */
  fresh: boolean;
}

/** Canvas 04 and 29, and the out-of-moves version: how your quest went, and the podium. */
export function QuestResult({ attempt, streak, board, nextAt, fresh }: Props) {
  const { t, i18n } = useLingui();
  const won = attempt.status === 'won';
  const share = shareLine(i18n, attempt, streak);
  const before = won ? streak - 1 : null;
  const me = useSession((s) => s.user);
  const [bump, setBump] = useState(false);
  const moves = t`${plural(attempt.playerMoves, { one: '# move', other: '# moves' })}`;
  const number = attempt.number;
  const ending = attempt.ending ? t(endingText(attempt.ending)) : null;
  const streakText = before !== null && fresh ? `x${before} → x${streak}` : `x${streak}`;
  const tiles = attempt.quality ?? Array.from({ length: attempt.playerMoves }, () => null);

  // Stars chime one after another with the pop, then the jingle, then the streak bumps.
  useEffect(() => {
    if (!fresh) return;
    if (!won) {
      playSound('lose');
      return;
    }
    burstConfetti();
    const timers = [
      ...Array.from({ length: attempt.stars }, (_, i) => window.setTimeout(() => playSound('star', { rate: 1 + i * 0.12 }), i * 160)),
      window.setTimeout(() => playSound('win'), 700),
      window.setTimeout(() => {
        setBump(true);
        playSound('streak');
      }, 1800),
    ];
    return () => timers.forEach(clearTimeout);
  }, [fresh, won, attempt.stars]);

  return (
    <div className="grid gap-6 py-2 md:min-h-[calc(100dvh-var(--shell-top,84px)-4rem)] md:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] md:items-center">
      <div className="flex flex-col items-center gap-4 text-center md:items-start md:text-left">
        <span className="arcade-label text-sm text-muted-foreground">
          {won ? <Trans>Quest #{number} cleared</Trans> : <Trans>Quest #{number} over</Trans>}
        </span>
        <h1
          className={cn(
            'font-display leading-none',
            won
              ? 'text-6xl text-primary [text-shadow:4px_4px_0_var(--pink),6px_6px_0_var(--ink)] md:text-7xl'
              : 'arcade-title text-4xl md:text-5xl',
            fresh && 'animate-title-slam',
          )}
        >
          {won ? <Trans>Victory!</Trans> : attempt.ending === 'move-limit' ? <Trans>Out of moves</Trans> : <Trans>Not today</Trans>}
        </h1>
        <div className="flex flex-wrap items-center justify-center gap-4">
          <Stars value={attempt.stars} size="xl" animate={fresh} className="max-sm:[&_svg]:size-12" />
          <span className="font-display text-xl tabular-nums">
            {moves} · {formatDuration(attempt.timeMs)}
          </span>
        </div>
        {won && attempt.safetyNetUsed && (
          <p className="text-sm font-semibold text-muted-foreground">
            <Trans>Your safety net caught one move, so 2 stars was the top today.</Trans>
          </p>
        )}
        {!won && ending && (
          <p className="font-semibold text-muted-foreground">
            <Trans>{ending}. Come back tomorrow!</Trans>
          </p>
        )}
        {tiles.length > 0 && (
          <div className="flex items-start gap-2">
            <MoveTiles moves={tiles} size="sm" className="max-w-[36rem]" />
            <InfoHint title={t`Your moves`}>
              <Trans>
                One square per move you made: green is good, yellow with a dot is an inaccuracy, orange with a ? is a mistake, red with an ✕
                is a blunder. Grey squares are still being checked.
              </Trans>
            </InfoHint>
          </div>
        )}
        {won ? (
          <Panel className="flex items-center gap-3 px-4 py-2.5">
            <Flame aria-hidden className={cn('size-6 fill-warning text-star', bump && 'animate-streak-bump')} />
            <span key={bump ? 'after' : 'before'} className={cn('arcade-label text-lg text-foreground', bump && 'animate-title-slam')}>
              <Trans>Streak {streakText}</Trans>
            </span>
            <BestStreak />
          </Panel>
        ) : (
          <NextIn at={nextAt} />
        )}
        <div className="flex w-full flex-wrap justify-center gap-3 md:justify-start">
          {share && <ShareButton text={share} />}
          {attempt.gameId && (
            <Button variant="secondary" size="lg" asChild>
              <Link to="/games/$id" params={{ id: attempt.gameId }}>
                <RotateCcw /> <Trans>Replay</Trans>
              </Link>
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 md:justify-start">
          {attempt.gameId && (
            <Button variant="quiet" size="sm" asChild>
              <Link to="/games/$id/review" params={{ id: attempt.gameId }}>
                <Sparkles /> <Trans>Review</Trans>
              </Link>
            </Button>
          )}
          <RecapButton number={attempt.number} />
          {won && <NextIn at={nextAt} className="ml-2" />}
        </div>
        <CommunityInvite place="quest" form="card" className="max-w-md" />
      </div>
      <Podium board={board} meId={me?.id ?? null} />
    </div>
  );
}

function BestStreak() {
  const trpc = useTRPC();
  const { data } = useQuery({ ...trpc.daily.history.queryOptions({ days: 1 }), select: (h) => h.stats.bestStreak });
  if (!data) return null;
  return (
    <span className="text-xs font-bold text-muted-foreground">
      <Trans>best x{data}</Trans>
    </span>
  );
}

const PLACE = {
  1: { bar: 'h-48 bg-primary', tint: 'bg-primary' },
  2: { bar: 'h-36 bg-accent', tint: 'bg-accent' },
  3: { bar: 'h-28 bg-warning', tint: 'bg-warning' },
} as const;

/** The day's top three, on blocks (a list on phones), plus who missed and who is still playing. */
function Podium({ board, meId }: { board: DailyLeaderboard | undefined; meId: string | null }) {
  const { t, i18n } = useLingui();
  if (!board) return null;
  const top = podium(board.entries);
  const footer = podiumFooter(i18n, board, meId);
  const label = board.scope === 'guild' ? t`This server's podium` : t`Today's podium`;
  return (
    <section className="flex flex-col gap-4">
      <PanelLabel className="self-center text-base">{label}</PanelLabel>
      {top.length === 0 ? (
        <p className="text-center text-sm font-bold text-muted-foreground">
          <Trans>Nobody has cleared it yet.</Trans>
        </p>
      ) : (
        <>
          <ol className="hidden items-end justify-center gap-3 md:flex">
            {top.map(({ entry, place }) => (
              <li key={entry.user.id} className="flex w-36 flex-col items-center gap-2">
                <UserAvatar user={entry.user} size="md" />
                <span className="arcade-label max-w-full truncate text-foreground">
                  {entry.user.id === meId ? t`You` : entry.user.name}
                </span>
                <span
                  className={cn(
                    'flex w-full flex-col items-center gap-1 rounded-t-[14px] border-3 border-ink pt-3 text-ink',
                    PLACE[place].bar,
                  )}
                >
                  <span className="font-display text-4xl leading-none">{place}</span>
                  <span className="text-sm font-black">
                    {t`${plural(entry.result?.playerMoves ?? 0, { one: '# move', other: '# moves' })}`}
                  </span>
                </span>
              </li>
            ))}
          </ol>
          <Panel className="flex flex-col gap-1 p-3 md:hidden">
            {[...top]
              .sort((a, b) => a.place - b.place)
              .map(({ entry, place }) => (
                <div key={entry.user.id} className="flex items-center gap-3 px-1 py-1">
                  <span className={cn('w-5 font-display text-lg', place === 1 ? 'text-primary' : 'text-muted-foreground')}>{place}</span>
                  <UserAvatar user={entry.user} size="sm" />
                  <span className="min-w-0 flex-1 truncate font-bold">{entry.user.id === meId ? t`You` : entry.user.name}</span>
                  <span className="font-display text-lg tabular-nums">{entry.result?.playerMoves}</span>
                </div>
              ))}
          </Panel>
        </>
      )}
      {footer && <p className="text-center text-xs font-bold text-muted-foreground">{footer}</p>}
    </section>
  );
}

/** The channel recap image: preview it, and inside Discord share it to any chat with Discord's share dialog. */
function RecapButton({ number }: { number: number }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const [open, setOpen] = useState(false);
  const scope = discordRoom ? 'guild' : 'global';
  const url = useQuery({ ...trpc.daily.recapUrl.queryOptions({ number, scope }), enabled: open, retry: false });
  const moment = useMutation(trpc.daily.recapMoment.mutationOptions());

  async function share() {
    try {
      await sharePicture(await loadDiscordSdk(), discordAccessToken(), (accessToken) => moment.mutateAsync({ number, scope, accessToken }));
      track('quest_recap_post', {});
      setOpen(false);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="quiet" size="sm">
          <Image /> <Trans>Recap</Trans>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-[min(56rem,calc(100vw-2rem))]">
        <DialogHeader>
          <DialogTitle>
            <Trans>Quest #{number} recap</Trans>
          </DialogTitle>
          <DialogDescription>
            {canSharePictures ? (
              <Trans>Share this picture to any Discord chat.</Trans>
            ) : (
              <Trans>How everyone did today, as a picture.</Trans>
            )}
          </DialogDescription>
        </DialogHeader>
        {url.data ? (
          <img
            src={url.data.url}
            alt={t`Quest ${number} results`}
            width={800}
            height={418}
            className="h-auto w-full rounded-[12px] border-3 border-ink"
          />
        ) : (
          <div className="grid aspect-[800/418] w-full place-items-center rounded-[12px] bg-muted text-sm font-bold text-muted-foreground">
            {url.isError ? errorMessage(url.error) : <Trans>Drawing...</Trans>}
          </div>
        )}
        {canSharePictures && (
          <Button disabled={moment.isPending || !url.data} onClick={() => void share()}>
            <Send /> <Trans>Share recap</Trans> <ArrowRight />
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
