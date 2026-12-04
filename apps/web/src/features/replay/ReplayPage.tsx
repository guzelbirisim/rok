import type { Side } from '@rok/rules';
import { type GameRecord, type PlayerInfo, resultText, timeControlText } from '@rok/shared';
import { useQuery } from '@tanstack/react-query';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  ExternalLink as ExternalIcon,
  Microscope,
  Pause,
  Play,
  Repeat2,
  Timer,
} from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import type { IllustrationName } from '@/assets/illustrations';
import { Board8 } from '@/boards/Board8';
import { TrayLine } from '@/boards/CapturedTray';
import { type TrayView, useCaptureTrays } from '@/boards/captureTrays';
import { GameFrame } from '@/boards/GameFrame';
import { MoveList } from '@/boards/MoveList';
import { CHAOS_RESULT_REASONS } from '@/features/chaos/labels';
import { formatGameDate, rowChip, rowTint, sideOf } from '@/features/games/gameView';
import { LoadError } from '@/features/games/LoadError';
import { playerVisual } from '@/features/games/players';
import { useTRPC } from '@/lib/trpc';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { InfoHint, Term } from '@/ui/kit';
import { Chip } from '@/ui/kit/Chip';
import { ExternalLink } from '@/ui/kit/ExternalLink';
import { HrefLink } from '@/ui/kit/HrefLink';
import { Illustration } from '@/ui/kit/Illustration';
import { Panel } from '@/ui/kit/Panel';
import { PlayerCard } from '@/ui/kit/PlayerChip';
import { Skeleton } from '@/ui/skeleton';
import { Tip } from '@/ui/tooltip';
import { buildReplay, endingTerm } from './replay';
import { ShareActions } from './ShareActions';
import { type ReplayCursor, useReplayCursor } from './useReplayCursor';

/** Wide enough for the result and moves beside the board. */
const WIDE = '(min-width: 1024px)';

/** Replay of a stored game: board, moves, players, result and share actions. Public. */
export function ReplayPage({ id }: { id: string }) {
  const trpc = useTRPC();
  const game = useQuery(trpc.games.get.queryOptions({ id }));
  if (game.isPending) return <ReplaySkeleton />;
  if (game.isError) return <LoadError error={game.error} notFoundTitle="Game not found" onRetry={() => void game.refetch()} />;
  // Chaos games are stored as engine moves that chess.js can't replay: show the record without a board.
  if (game.data.meta?.chaos) return <ChaosRecordView game={game.data} />;
  return <ReplayView game={game.data} />;
}

function ChaosRecordView({ game }: { game: GameRecord }) {
  const reason = game.meta?.chaos ? CHAOS_RESULT_REASONS[game.meta.chaos.reason] : undefined;
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4 pt-2">
      <Panel className="flex flex-col gap-3 p-4">
        <div className="flex items-center gap-3">
          <Illustration name="dizzyFace" className="size-14 shrink-0" float />
          <div className="flex min-w-0 flex-col">
            <h1 className="font-display text-xl leading-tight">{resultText(game)}</h1>
            <span className="text-sm font-semibold text-muted-foreground">{formatGameDate(game.endedAt, Date.now())}</span>
            {reason && <span className="text-sm font-semibold text-muted-foreground">Won {reason}</span>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Chip tint={rowTint(game)}>{rowChip(game)}</Chip>
          <Chip>
            <Timer /> <Term id="time-control">{timeControlText(game.timeControl)}</Term>
          </Chip>
        </div>
        <p className="text-sm font-semibold text-muted-foreground">
          Chaos games can't be replayed on a board yet. Here are the moves as they were played.
        </p>
      </Panel>
      <PlayerRow player={game.white} color="white" result={game.result} />
      <PlayerRow player={game.black} color="black" result={game.result} />
      <Panel className="p-1.5">
        <MoveList sans={game.moves} current={game.moves.length - 1} className="max-h-72" />
      </Panel>
    </div>
  );
}

function ReplayView({ game }: { game: GameRecord }) {
  const me = useSession((s) => s.user);
  const replay = useMemo(() => buildReplay(game), [game]);
  const [orientation, setOrientation] = useState<Side>(() => (me && sideOf(game, me.id) === 'black' ? 'black' : 'white'));
  const flip = useCallback(() => setOrientation((o) => (o === 'white' ? 'black' : 'white')), []);
  const cursor = useReplayCursor(replay.sans.length, flip);
  const frame = replay.frames[cursor.index + 1] ?? replay.frames[0]!;
  const compact = useIsCompact();
  const wide = useMediaQuery(WIDE);
  // Stepping through a replay never animates: the trays just follow the shown move.
  const { trays } = useCaptureTrays(game.initialFen, game.moves, { shownPly: cursor.index });

  const board = (
    <Board8
      fen={frame.fen}
      lastMove={frame.lastMove}
      orientation={orientation}
      reserve={compact ? 16 : 0}
      className={compact ? undefined : 'w-full'}
    />
  );
  const top = orientation === 'white' ? 'black' : 'white';
  const bottom = orientation;

  if (compact)
    return (
      <div className="flex h-dvh items-center gap-3 p-2">
        {/* Height-sized, but always leaves ~2 control buttons of width for the side column. */}
        <div className="w-[min(calc(100dvh-16px),calc(100vw-136px))] shrink-0">{board}</div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <span className="truncate font-display text-sm font-semibold">{resultText(game)}</span>
          <span className="font-display text-xs text-muted-foreground">
            {cursor.index + 1} / {replay.sans.length}
          </span>
          <Controls cursor={cursor} onFlip={flip} small className="flex-wrap" />
        </div>
      </div>
    );

  const moves = (
    <Panel className={cn('p-1.5', wide && 'flex min-h-0 flex-1 flex-col')}>
      <MoveList
        sans={replay.sans}
        current={cursor.index}
        onSelect={cursor.go}
        blackFirst={replay.blackFirst}
        firstMoveNumber={replay.firstMoveNumber}
        className={wide ? 'min-h-0' : 'max-h-56'}
      />
    </Panel>
  );
  const info = (
    <>
      <ResultCard game={game} />
      {moves}
      <ShareActions game={game} />
    </>
  );
  return (
    <div className="flex flex-col gap-4">
      <GameFrame
        board={board}
        top={<PlayerRow player={game[top]} color={top} result={game.result} tray={trays[top]} />}
        bottom={<PlayerRow player={game[bottom]} color={bottom} result={game.result} tray={trays[bottom]} />}
        controls={<Controls cursor={cursor} onFlip={flip} />}
        side={wide && info}
      />
      {!wide && <aside className="flex min-w-0 flex-col gap-3">{info}</aside>}
    </div>
  );
}

function score(result: GameRecord['result'], color: Side): string | null {
  if (!result) return null;
  if (result === '1/2-1/2') return '½';
  return (result === '1-0') === (color === 'white') ? '1' : '0';
}

function PlayerRow({ player, color, result, tray }: { player: PlayerInfo; color: Side; result: GameRecord['result']; tray?: TrayView }) {
  const visual = playerVisual(player);
  const points = score(result, color);
  return (
    <PlayerCard
      user={visual}
      color={color}
      subtitle={<TrayLine tray={tray}>{visual.detail}</TrayLine>}
      clock={
        points && (
          <span
            className={cn(
              'grid size-9 place-items-center rounded-[10px] border-3 border-ink font-display text-lg',
              points === '1' ? 'bg-primary text-ink' : 'bg-ink text-muted-foreground',
            )}
          >
            {points}
          </span>
        )
      }
    />
  );
}

function resultIllustration(game: GameRecord): IllustrationName {
  if (!game.result) return 'ghost';
  if (game.result === '1/2-1/2') return 'handshake';
  return 'trophy';
}

function ResultCard({ game }: { game: GameRecord }) {
  return (
    <Panel className="flex flex-col gap-3 p-4">
      <div className="flex items-center gap-3">
        <Illustration name={resultIllustration(game)} className="size-14 shrink-0" float />
        <div className="flex min-w-0 flex-col">
          <h1 className="font-display text-xl leading-tight">{resultText(game)}</h1>
          <span className="text-sm font-semibold text-muted-foreground">{formatGameDate(game.endedAt, Date.now())}</span>
          <EndingLine game={game} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Chip tint={rowTint(game)}>{rowChip(game)}</Chip>
        <Chip>
          <Timer /> <Term id="time-control">{timeControlText(game.timeControl)}</Term>
        </Chip>
        {game.source?.url && (
          <ExternalLink
            href={game.source.url}
            className="arcade-label inline-flex items-center gap-1 rounded-md bg-ink px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground [&_svg]:size-3.5"
          >
            {game.source.site} <ExternalIcon />
          </ExternalLink>
        )}
      </div>
      <Button asChild variant="accent">
        <HrefLink href={`/games/${encodeURIComponent(game.id)}/review`}>
          <Microscope /> Review
        </HrefLink>
      </Button>
      <p className="-mt-1 text-center text-xs font-semibold text-muted-foreground">See the best moves and where it turned</p>
    </Panel>
  );
}

function Controls({ cursor, onFlip, small, className }: { cursor: ReplayCursor; onFlip: () => void; small?: boolean; className?: string }) {
  const size = small ? 'icon-sm' : 'icon';
  return (
    <div className={cn('flex items-center justify-center gap-2', small && 'justify-start gap-1.5', className)}>
      {!small && (
        <Tip label="Go to the start (Home)">
          <Button size={size} variant="secondary" aria-label="Start" disabled={cursor.index < 0} onClick={() => cursor.go(-1)}>
            <ChevronFirst />
          </Button>
        </Tip>
      )}
      <Tip label="Back one move (←)">
        <Button size={size} variant="secondary" aria-label="Back" disabled={cursor.index < 0} onClick={() => cursor.go(cursor.index - 1)}>
          <ChevronLeft />
        </Button>
      </Tip>
      <Tip label={cursor.playing ? 'Pause (Space)' : 'Play the game (Space)'}>
        <Button
          size={size}
          variant="primary"
          aria-label={cursor.playing ? 'Pause' : 'Play'}
          disabled={cursor.last < 0}
          onClick={cursor.togglePlay}
        >
          {cursor.playing ? <Pause /> : <Play />}
        </Button>
      </Tip>
      <Tip label="Next move (→)">
        <Button
          size={size}
          variant="secondary"
          aria-label="Next"
          disabled={cursor.index >= cursor.last}
          onClick={() => cursor.go(cursor.index + 1)}
        >
          <ChevronRight />
        </Button>
      </Tip>
      {!small && (
        <Tip label="Go to the end (End)">
          <Button
            size={size}
            variant="secondary"
            aria-label="End"
            disabled={cursor.index >= cursor.last}
            onClick={() => cursor.go(cursor.last)}
          >
            <ChevronLast />
          </Button>
        </Tip>
      )}
      <Tip label="Flip board (F)">
        <Button size={size} variant="ghost" aria-label="Flip board" onClick={onFlip}>
          <Repeat2 />
        </Button>
      </Tip>
      {/* Picture-in-picture stays uncluttered: no help there. */}
      {!small && (
        <InfoHint title="Watching a replay">
          <p>Use the buttons, or tap any move in the list to jump there.</p>
          <p className="mt-2 hidden md:block">Keys: ← and → step, Home and End jump, Space plays, F flips the board.</p>
        </InfoHint>
      )}
    </div>
  );
}

function ReplaySkeleton() {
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

/** "Ended by checkmate", with the chess word explained on tap. */
function EndingLine({ game }: { game: GameRecord }) {
  const ending = endingTerm(game);
  if (!ending) return null;
  return (
    <span className="text-sm font-semibold text-muted-foreground">
      Ended by <Term id={ending.id}>{ending.word}</Term>
    </span>
  );
}
