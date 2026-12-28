import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { DailyAttemptView, DailyLeaderboard } from '@rok/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, ArrowRight, Flame, Image, RotateCcw, Send, Sparkles, Undo2 } from 'lucide-react';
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
import { InfoHint, Term } from '@/ui/kit';
import { MoveTiles } from '@/ui/kit/MoveTiles';
import { Panel } from '@/ui/kit/Panel';
import { Stars } from '@/ui/kit/Stars';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { CommunityInvite } from '../community/CommunityInvite';
import { endingText, formatDuration, shareLine } from './daily';
import { NextIn } from './NextIn';
import { PastQuestsButton } from './PastQuestsDialog';
import { PanelLabel, PracticeChip } from './QuestParts';
import { podium, podiumFooter } from './quest';
import { ShareButton } from './ShareButton';

/** Two of the big buttons fit side by side on a phone. */
const PHONE_BUTTON = 'max-sm:min-h-12 max-sm:px-4 max-sm:text-base';

interface Props {
  attempt: DailyAttemptView;
  /** Your day streak now. */
  streak: number;
  board: DailyLeaderboard | undefined;
  /** When the next quest starts (absolute ms). */
  nextAt: number;
  /** Finished just now: play the stars, the jingle and the streak bump. */
  fresh: boolean;
  /** A practice run of this quest is waiting to be finished. */
  practiceRunning: boolean;
  startingPractice: boolean;
  /** Play the quest again (or go on with the practice run). */
  onPractice: () => void;
  /** An older day's quest, not today's. */
  past?: boolean;
  /** From a practice run's result back to the one that counts; null when there is none. */
  onBack: (() => void) | null;
}

/** Canvas 04 and 29, and the out-of-moves version: how your quest went, and the podium. */
export function QuestResult({
  attempt,
  streak,
  board,
  nextAt,
  fresh,
  past = false,
  practiceRunning,
  startingPractice,
  onPractice,
  onBack,
}: Props) {
  const { t, i18n } = useLingui();
  const won = attempt.status === 'won';
  const { accuracy, practice, stars } = attempt;
  const share = practice ? null : shareLine(i18n, attempt, streak);
  const me = useSession((s) => s.user);
  const [bump, setBump] = useState(false);
  const moves = t`${plural(attempt.playerMoves, { one: '# move', other: '# moves' })}`;
  const number = attempt.number;
  const ending = attempt.ending ? t(endingText(attempt.ending)) : null;
  const streakText = fresh && !past && streak > 0 ? `x${streak - 1} → x${streak}` : `x${streak}`;
  const tiles = attempt.quality ?? Array.from({ length: attempt.playerMoves }, () => null);

  // The jingle, then the streak bumps. The stars come a few seconds later, once the server has checked the moves.
  useEffect(() => {
    if (!fresh) return;
    if (won) burstConfetti();
    playSound(won ? 'win' : 'lose');
    // Playing keeps the streak, win or lose.
    if (practice || past) return;
    const timer = window.setTimeout(() => {
      setBump(true);
      playSound('streak');
    }, 1100);
    return () => clearTimeout(timer);
  }, [fresh, won, practice, past]);
  useEffect(() => {
    if (!fresh || !stars) return;
    const timers = Array.from({ length: stars }, (_, i) => window.setTimeout(() => playSound('star', { rate: 1 + i * 0.12 }), i * 160));
    return () => timers.forEach(clearTimeout);
  }, [fresh, stars]);

  return (
    <div className="grid gap-6 py-2 md:min-h-[calc(100dvh-var(--shell-top,84px)-4rem)] md:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] md:items-center">
      <div className="flex flex-col items-center gap-4 text-center md:items-start md:text-left">
        {practice && <PracticeChip />}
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
          <Stars value={stars ?? 0} size="xl" animate={fresh} className="max-sm:[&_svg]:size-12" />
          <span className="font-display text-xl tabular-nums">
            {moves} · {formatDuration(attempt.timeMs)}
          </span>
        </div>
        {accuracy !== null ? (
          <p className="font-bold">
            <Term id="accuracy">
              <Trans>Accuracy</Trans>
            </Term>{' '}
            <span className="font-display tabular-nums">{accuracy}</span>
          </p>
        ) : (
          won &&
          stars === null && (
            <p role="status" className="text-sm font-semibold text-muted-foreground">
              <Trans>Checking your moves for stars...</Trans>
            </p>
          )
        )}
        {practice && (
          <p className="text-sm font-semibold text-muted-foreground">
            <Trans>Practice doesn't count for stars, streaks or the board.</Trans>
          </p>
        )}
        {!won && ending && (
          <p className="font-semibold text-muted-foreground">
            {practice || past ? ending : <Trans>{ending}. Try again for practice, or come back tomorrow!</Trans>}
          </p>
        )}
        {/* On phones the buttons come before the squares, the rest after: a long quest has a hundred of them. */}
        {tiles.length > 0 && (
          <div className="flex items-start gap-2 max-md:order-1">
            <MoveTiles moves={tiles} size={tiles.length > 40 ? 'xs' : 'sm'} className="max-w-[36rem]" />
            <InfoHint title={t`Your moves`}>
              <Trans>
                One square per move you made: green is good, yellow with a dot is an inaccuracy, orange with a ? is a mistake, red with ??
                is a blunder. Grey squares are still being checked.
              </Trans>
            </InfoHint>
          </div>
        )}
        {!practice && !past && (
          <Panel className="flex items-center gap-3 px-4 py-2.5">
            <Flame aria-hidden className={cn('size-6 fill-warning text-star', bump && 'animate-streak-bump')} />
            <span key={bump ? 'after' : 'before'} className={cn('arcade-label text-lg text-foreground', bump && 'animate-title-slam')}>
              <Trans>Streak {streakText}</Trans>
            </span>
            <BestStreak />
          </Panel>
        )}
        <div className="flex w-full flex-wrap justify-center gap-3 md:justify-start">
          {share && <ShareButton text={share} className={PHONE_BUTTON} />}
          <Button
            variant={practice ? 'primary' : 'secondary'}
            size="lg"
            className={PHONE_BUTTON}
            disabled={startingPractice}
            onClick={onPractice}
          >
            <Undo2 /> {practiceRunning ? <Trans>Continue practice</Trans> : <Trans>Try again</Trans>}
          </Button>
          {practice && onBack && (
            <Button variant="secondary" size="lg" className={PHONE_BUTTON} onClick={onBack}>
              <ArrowLeft /> <Trans>Your result</Trans>
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 max-md:order-1 md:justify-start">
          {attempt.gameId && (
            <>
              <Button variant="quiet" size="sm" asChild>
                <Link to="/games/$id" params={{ id: attempt.gameId }}>
                  <RotateCcw /> <Trans>Replay</Trans>
                </Link>
              </Button>
              <Button variant="quiet" size="sm" asChild>
                <Link to="/games/$id/review" params={{ id: attempt.gameId }}>
                  <Sparkles /> <Trans>Review</Trans>
                </Link>
              </Button>
            </>
          )}
          {!practice && <RecapButton number={attempt.number} />}
          {!past && <PastQuestsButton />}
          {!past && <NextIn at={nextAt} className="ml-2" />}
        </div>
        {attempt.botHealth && attempt.botHealth.length > 1 && <BotHealthChart health={attempt.botHealth} />}
        <CommunityInvite place="quest" form="card" className="max-w-md max-md:order-1" />
      </div>
      <Podium board={board} meId={me?.id ?? null} past={past} />
    </div>
  );
}

/** The bot's winning chances over the run, hidden until it's over: every jump up was a slip. */
function BotHealthChart({ health }: { health: readonly number[] }) {
  const { t } = useLingui();
  const start = health[0]!;
  const end = health.at(-1)!;
  const points = health.map((h, i) => `${(i / (health.length - 1)) * 100},${100 - h}`).join(' ');
  return (
    <Panel className="flex w-full max-w-md flex-col gap-2 p-3 max-md:order-1">
      <PanelLabel>
        <Trans>Bot health</Trans>
        <InfoHint title={t`Bot health`}>
          <Trans>How likely the bot was to win, move by move. Good moves drain it, and a jump up shows where you slipped.</Trans>
        </InfoHint>
      </PanelLabel>
      <svg
        role="img"
        aria-label={t`Bot health went from ${start} to ${end}`}
        viewBox="0 -3 100 106"
        preserveAspectRatio="none"
        className="h-16 w-full rounded-[8px] bg-ink"
      >
        <polygon points={`0,100 ${points} 100,100`} fill="var(--pink)" fillOpacity="0.25" />
        <polyline
          points={points}
          fill="none"
          stroke="var(--pink)"
          strokeWidth="2.5"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </Panel>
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
function Podium({ board, meId, past }: { board: DailyLeaderboard | undefined; meId: string | null; past: boolean }) {
  const { t, i18n } = useLingui();
  if (!board) return null;
  const top = podium(board.entries);
  const footer = podiumFooter(i18n, board, meId);
  const label = board.scope === 'guild' ? t`This server's podium` : past ? t`Podium` : t`Today's podium`;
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
