import { useLingui } from '@lingui/react/macro';
import type { Side } from '@rok/rules';
import type { GameRecord } from '@rok/shared';
import { useQuery } from '@tanstack/react-query';
import { Suspense, useCallback, useMemo, useState } from 'react';
import { Board8 } from '@/boards/Board8';
import { railsFor, useCaptureTrays } from '@/boards/captureTrays';
import { GameFrame } from '@/boards/GameFrame';
import { MoveList } from '@/boards/MoveList';
import { sideOf } from '@/features/games/gameView';
import { LoadError } from '@/features/games/LoadError';
import { useTRPC } from '@/lib/trpc';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { useSession } from '@/stores/session';
import { Panel } from '@/ui/kit/Panel';
import { modeReplayView } from './modeReplay';
import { CompactReplay, endingLine, ReplayControls, ReplayPlayerRow, ReplayResultCard, ReplaySkeleton } from './ReplayKit';
import { buildReplay } from './replay';
import { ShareActions } from './ShareActions';
import { useReplayCursor } from './useReplayCursor';

/** Wide enough for the result and moves beside the board. */
const WIDE = '(min-width: 1024px)';
/** Replay of a stored game: board, moves, players, result and share actions. Public. */
export function ReplayPage({ id }: { id: string }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const game = useQuery(trpc.games.get.queryOptions({ id }));
  if (game.isPending) return <ReplaySkeleton />;
  if (game.isError) return <LoadError error={game.error} notFoundTitle={t`Game not found`} onRetry={() => void game.refetch()} />;
  const ModeReplay = modeReplayView(game.data.mode);
  if (ModeReplay)
    return (
      <Suspense fallback={<ReplaySkeleton />}>
        <ModeReplay game={game.data} replay={game.data.replay ?? null} />
      </Suspense>
    );
  return <ReplayView game={game.data} />;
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
  // Stepping through a replay never animates: the rails just follow the shown move.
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

  if (compact) return <CompactReplay board={board} game={game} controls={<ReplayControls cursor={cursor} onFlip={flip} small />} />;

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
      <ReplayResultCard game={game} ending={endingLine(game)} review />
      {moves}
      <ShareActions game={game} />
    </>
  );
  return (
    <div className="flex flex-col gap-4">
      <GameFrame
        board={board}
        rails={railsFor(trays, bottom)}
        top={<ReplayPlayerRow player={game[top]} color={top} result={game.result} />}
        bottom={<ReplayPlayerRow player={game[bottom]} color={bottom} result={game.result} />}
        controls={<ReplayControls cursor={cursor} onFlip={flip} />}
        side={wide && info}
      />
      {!wide && <aside className="flex min-w-0 flex-col gap-3">{info}</aside>}
    </div>
  );
}
