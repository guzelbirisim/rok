import { Trans, useLingui } from '@lingui/react/macro';
import type { Side } from '@rok/rules';
import type { GameRecord, PlayerInfo } from '@rok/shared';
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, Microscope, Pause, Play, Repeat2, Timer } from 'lucide-react';
import type { ReactNode } from 'react';
import type { IllustrationName } from '@/assets/illustrations';
import { formatGameDate, rowChip, rowTint } from '@/features/games/gameView';
import { playerVisual } from '@/features/games/players';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { InfoHint, Term } from '@/ui/kit';
import { Chip } from '@/ui/kit/Chip';
import { HrefLink } from '@/ui/kit/HrefLink';
import { Illustration } from '@/ui/kit/Illustration';
import { Panel } from '@/ui/kit/Panel';
import { PlayerCard, PlayerChip } from '@/ui/kit/PlayerChip';
import { Skeleton } from '@/ui/skeleton';
import { Tip } from '@/ui/tooltip';
import { resultLine, timeControlLabel } from './gameText';
import { endingTerm, REPLAY_SPEEDS } from './replay';
import type { ReplayCursor } from './useReplayCursor';

/**
 * The pieces every replay screen shares (standard games and each mode's `ReplayView`): timeline
 * controls, the result card, player rows and the loading skeleton.
 */

/** "Ended by checkmate", with the chess word explained on tap; undefined when there's nothing to explain. */
export function endingLine(game: Pick<GameRecord, 'result' | 'termination'>): ReactNode {
  const ending = endingTerm(game);
  if (!ending) return undefined;
  return <EndingLine id={ending.id} word={ending.word} />;
}

function EndingLine({ id, word }: NonNullable<ReturnType<typeof endingTerm>>) {
  const { t } = useLingui();
  const term = <Term id={id}>{t(word)}</Term>;
  return <Trans>Ended by {term}</Trans>;
}

/**
 * Play/pause, step, jump, a scrub bar and the speed. Keys come from `useReplayCursor`.
 * `small` is picture-in-picture: step and play only, plus the bar. `onFlip` adds a flip button.
 */
export function ReplayControls({
  cursor,
  onFlip,
  small,
  className,
}: {
  cursor: ReplayCursor;
  onFlip?: () => void;
  small?: boolean;
  className?: string;
}) {
  const { t } = useLingui();
  const size = small ? 'icon-sm' : 'icon';
  const atStart = cursor.index < 0;
  const atEnd = cursor.index >= cursor.last;
  return (
    <div className={cn('mx-auto flex w-full min-w-0 max-w-md flex-col gap-2', className)}>
      <div className={cn('flex flex-wrap items-center justify-center gap-2', small && 'justify-start gap-1.5')}>
        {/* Under 420px the scrub bar does the jumping, so the row fits on one line. */}
        {!small && (
          <Tip label={t`Go to the start (Home)`}>
            <Button
              size={size}
              variant="secondary"
              aria-label={t({ message: 'Start', context: 'replay' })}
              disabled={atStart}
              onClick={() => cursor.go(-1)}
              className="max-[419px]:hidden"
            >
              <ChevronFirst />
            </Button>
          </Tip>
        )}
        <Tip label={t`Back one move (←)`}>
          <Button size={size} variant="secondary" aria-label={t`Back`} disabled={atStart} onClick={() => cursor.go(cursor.index - 1)}>
            <ChevronLeft />
          </Button>
        </Tip>
        <Tip label={cursor.playing ? t`Pause (Space)` : t`Play the game (Space)`}>
          <Button
            size={size}
            variant="primary"
            aria-label={cursor.playing ? t({ message: 'Pause', context: 'replay' }) : t({ message: 'Play', context: 'replay' })}
            disabled={cursor.last < 0}
            onClick={cursor.togglePlay}
          >
            {cursor.playing ? <Pause /> : <Play />}
          </Button>
        </Tip>
        <Tip label={t`Next move (→)`}>
          <Button
            size={size}
            variant="secondary"
            aria-label={t({ message: 'Next', context: 'replay' })}
            disabled={atEnd}
            onClick={() => cursor.go(cursor.index + 1)}
          >
            <ChevronRight />
          </Button>
        </Tip>
        {!small && (
          <Tip label={t`Go to the end (End)`}>
            <Button
              size={size}
              variant="secondary"
              aria-label={t`End`}
              disabled={atEnd}
              onClick={() => cursor.go(cursor.last)}
              className="max-[419px]:hidden"
            >
              <ChevronLast />
            </Button>
          </Tip>
        )}
        {onFlip && (
          <Tip label={t`Flip board (F)`}>
            <Button size={size} variant="ghost" aria-label={t`Flip board`} onClick={onFlip}>
              <Repeat2 />
            </Button>
          </Tip>
        )}
        {/* Picture-in-picture stays uncluttered: no help there. */}
        {!small && (
          <InfoHint title={t`Watching a replay`}>
            <p>
              <Trans>
                Use the buttons, drag the bar, or tap any move in the list to jump there. The speed button sets how fast Play goes.
              </Trans>
            </p>
            <p className="mt-2 hidden md:block">
              <Trans>Keys: ← and → step, Home and End jump, Space plays, + and - change the speed, F flips the board.</Trans>
            </p>
          </InfoHint>
        )}
      </div>
      <ReplayScrubber cursor={cursor} small={small} />
    </div>
  );
}

/** The timeline bar: drag to any move, with the move count and (not in PiP) the speed. */
function ReplayScrubber({ cursor, small }: { cursor: ReplayCursor; small?: boolean }) {
  const { t } = useLingui();
  const shown = cursor.index + 1;
  const total = cursor.last + 1;
  const next = REPLAY_SPEEDS[(REPLAY_SPEEDS.indexOf(cursor.speed) + 1) % REPLAY_SPEEDS.length]!;
  const speed = cursor.speed;
  return (
    <div className="flex min-w-0 items-center gap-2">
      <input
        type="range"
        min={0}
        max={Math.max(total, 0)}
        step={1}
        value={shown}
        disabled={total === 0}
        aria-label={t`Move`}
        aria-valuetext={t`Move ${shown} of ${total}`}
        onChange={(e) => cursor.go(Number(e.currentTarget.value) - 1)}
        className="h-6 min-w-0 flex-1 cursor-pointer accent-primary disabled:cursor-default"
      />
      <span className="shrink-0 font-display text-xs tabular-nums text-muted-foreground">
        {shown} / {total}
      </span>
      {!small && (
        <Tip label={t`Play speed (+ and -)`}>
          <Button
            size="sm"
            variant="quiet"
            className="w-14 shrink-0 px-0 tabular-nums"
            aria-label={t`Play speed ${speed}x, tap for ${next}x`}
            onClick={() => cursor.setSpeed(next)}
          >
            {speed}x
          </Button>
        </Tip>
      )}
    </div>
  );
}

function score(result: GameRecord['result'], color: Side): string | null {
  if (!result) return null;
  if (result === '1/2-1/2') return '½';
  return (result === '1-0') === (color === 'white') ? '1' : '0';
}

/**
 * One side of a two-sided game: the player (or team), their color and their score once it's over.
 * `slim` is one short line with `extra` (a pocket) beside the name, for phones where every pixel of height
 * goes to the board.
 */
export function ReplayPlayerRow({
  player,
  color,
  result,
  subtitle,
  slim,
  extra,
}: {
  player: PlayerInfo;
  color: Side;
  result: GameRecord['result'];
  /** Replaces the player's detail line. */
  subtitle?: ReactNode;
  slim?: boolean;
  /** Slim rows: shown between the name and the score. */
  extra?: ReactNode;
}) {
  const visual = playerVisual(player);
  const points = score(result, color);
  const badge = points && (
    <span
      className={cn(
        'grid shrink-0 place-items-center border-3 border-ink font-display',
        slim ? 'size-7 rounded-[8px] text-sm' : 'size-9 rounded-[10px] text-lg',
        points === '1' ? 'bg-primary text-ink' : 'bg-ink text-muted-foreground',
      )}
    >
      {points}
    </span>
  );
  if (slim)
    return (
      <div className="flex min-w-0 items-center gap-1.5">
        {/* No color dot: the pocket's pieces already show the color, and the name needs the room. */}
        <PlayerChip user={visual} className="min-w-0 shrink" />
        <div className="ml-auto flex shrink-0 items-center">{extra}</div>
        {badge}
      </div>
    );
  // A team named after its players ("Dan & Cara") needs no "Dan + Cara" line under it.
  const repeatsName = player.kind === 'team' && player.members.every((m) => player.name.includes(m.name));
  const detail = subtitle ?? (repeatsName ? null : visual.detail);
  return <PlayerCard user={visual} color={color} subtitle={detail} clock={badge} />;
}

function resultIllustration(game: GameRecord): IllustrationName {
  if (!game.result) return 'ghost';
  if (game.result === '1/2-1/2') return 'handshake';
  return 'trophy';
}

/**
 * The result card beside a replay: who won, when, how it ended, the mode chip and time control.
 * `review` adds the engine review link (standard chess only).
 */
export function ReplayResultCard({
  game,
  title,
  illustration,
  ending,
  review,
  children,
}: {
  game: GameRecord;
  /** Instead of "White won" (games with more than two sides). */
  title?: ReactNode;
  illustration?: IllustrationName;
  /** A line under the date: "Ended by checkmate". */
  ending?: ReactNode;
  review?: boolean;
  /** Extra chips after the time control. */
  children?: ReactNode;
}) {
  const { i18n } = useLingui();
  return (
    <Panel className="@container flex flex-col gap-3 p-4">
      {/* In a narrow side column the picture goes above the title, which shrinks (never under Bungee's 18px), so a long word stays whole. */}
      <div className="flex flex-col items-start gap-2 @[14rem]:flex-row @[14rem]:items-center @[14rem]:gap-3">
        <Illustration name={illustration ?? resultIllustration(game)} className="size-12 shrink-0 @[14rem]:size-14" float />
        <div className="flex min-w-0 flex-col">
          <h1 className="font-display text-[clamp(18px,9cqw,20px)] leading-tight">{title ?? resultLine(i18n, game)}</h1>
          <span className="text-sm font-semibold text-muted-foreground">{formatGameDate(i18n, game.endedAt, Date.now())}</span>
          {ending && <span className="text-sm font-semibold text-muted-foreground">{ending}</span>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Chip tint={rowTint(game)}>{rowChip(i18n, game)}</Chip>
        <Chip>
          <Timer /> <Term id="time-control">{timeControlLabel(i18n, game.timeControl)}</Term>
        </Chip>
        {children}
      </div>
      {review && (
        <>
          <Button asChild variant="accent">
            <HrefLink href={`/games/${encodeURIComponent(game.id)}/review`}>
              <Microscope /> <Trans>Review</Trans>
            </HrefLink>
          </Button>
          <p className="-mt-1 text-center text-xs font-semibold text-muted-foreground">
            <Trans>See the best moves and where it turned</Trans>
          </p>
        </>
      )}
    </Panel>
  );
}

/**
 * Picture-in-picture replay: the board at full height on the left, the result and small controls
 * (`<ReplayControls small />`) beside it.
 */
export function CompactReplay({
  board,
  game,
  title,
  controls,
}: {
  board: ReactNode;
  game: GameRecord;
  title?: ReactNode;
  controls: ReactNode;
}) {
  const { i18n } = useLingui();
  return (
    <div className="flex h-dvh items-center gap-3 p-2">
      {/* Height-sized, but always leaves ~2 control buttons of width for the side column. */}
      <div className="w-[min(calc(100dvh-16px),calc(100vw-136px))] shrink-0">{board}</div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <span className="truncate font-display text-sm font-semibold">{title ?? resultLine(i18n, game)}</span>
        {controls}
      </div>
    </div>
  );
}

export function ReplaySkeleton() {
  return (
    <div className="grid gap-4 pt-2 md:grid-cols-[minmax(0,1fr)_minmax(17rem,22rem)]">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-14" />
        <Skeleton className="board-fit mx-auto aspect-square w-full [--board-reserve:260px]" />
        <Skeleton className="h-14" />
      </div>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-40 rounded-3xl" />
        <Skeleton className="h-56 rounded-3xl" />
      </div>
    </div>
  );
}
