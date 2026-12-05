import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { Side } from '@rok/rules';
import type { BughouseBoardId, BughouseSeat, GameRecord } from '@rok/shared';
import { ArrowLeftRightIcon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Board8 } from '@/boards/Board8';
import { GameFrame } from '@/boards/GameFrame';
import { Pocket } from '@/boards/Pocket';
import { playerVisual } from '@/features/games/players';
import { CompactReplay, endingLine, ReplayControls, ReplayResultCard } from '@/features/replay/ReplayKit';
import { ShareActions } from '@/features/replay/ShareActions';
import { useReplayCursor } from '@/features/replay/useReplayCursor';
import { playSound } from '@/lib/sound';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { useSession } from '@/stores/session';
import { Clock } from '@/ui/kit/Clock';
import { EmptyState } from '@/ui/kit/EmptyState';
import { Panel } from '@/ui/kit/Panel';
import { PlayerCard } from '@/ui/kit/PlayerChip';
import type { ReplayViewProps } from '../types';
import { bughouseTeamLabel } from './index';
import { type BughouseFrame, bughouseFrames } from './replayFrames';

/** Wide enough for the other board and the moves beside the big one. */
const WIDE = '(min-width: 1024px)';

const other = (side: Side): Side => (side === 'white' ? 'black' : 'white');
const otherBoard = (id: BughouseBoardId): BughouseBoardId => (id === 'a' ? 'b' : 'a');

/** Who sat in a seat, from the stored game's seat list. */
function seatPlayer(game: GameRecord, seat: string) {
  const found = game.meta?.seats?.find((s) => s.seat === seat);
  return found ? playerVisual(found.player) : { name: '?', avatarUrl: '', detail: null };
}

/** One player of one board at the shown moment: name, color, pocket and clock. */
function PlayerRow({ game, frame, board, color }: { game: GameRecord; frame: BughouseFrame; board: BughouseBoardId; color: Side }) {
  const seat: BughouseSeat = `${board}-${color}`;
  const visual = seatPlayer(game, seat);
  return (
    <PlayerCard
      user={visual}
      color={color}
      subtitle={<Pocket pocket={frame.boards[board].pockets[color]} color={color} size="sm" className="pt-0" />}
      clock={<Clock ms={frame.clocks[seat]} size="sm" />}
    />
  );
}

/** Board8 only knows normal moves, so one step forward onto a drop on the big board plays the move sound here, like live. */
function useDropSound(replay: ReplayViewProps<'bughouse'>['replay'], index: number, bigId: BughouseBoardId) {
  const seen = useRef(index);
  useEffect(() => {
    const before = seen.current;
    seen.current = index;
    const move = replay?.moves[index]?.move;
    if (index === before + 1 && move?.board === bigId && move.uci.includes('@')) playSound('move');
  }, [replay, index, bigId]);
}

/**
 * A stored Bughouse match, both boards in step: every move and drop in the order they were played,
 * the pockets and all four clocks as they were. Tap the small board to make it big.
 */
export function BughouseReplay({ game, replay }: ReplayViewProps<'bughouse'>) {
  const { t } = useLingui();
  const me = useSession((s) => s.user);
  const frames = useMemo(() => (replay ? bughouseFrames(replay) : []), [replay]);
  // The viewer's own board and color first, if they played.
  const mine = game.meta?.seats?.find((s) => s.player.kind === 'user' && s.player.user.id === me?.id)?.seat;
  const [bigId, setBigId] = useState<BughouseBoardId>(mine?.startsWith('b') ? 'b' : 'a');
  const [homeColor, setHomeColor] = useState<Side>(mine?.endsWith('black') ? 'black' : 'white');
  const flip = useCallback(() => setHomeColor((c) => other(c)), []);
  const cursor = useReplayCursor(replay?.moves.length ?? 0, flip);
  const compact = useIsCompact();
  const wide = useMediaQuery(WIDE);
  useDropSound(replay, cursor.index, bigId);

  if (!replay) {
    return (
      <EmptyState
        illustration="ghost"
        title={msg`No replay for this game`}
        description={msg`It was played before Bughouse replays were kept.`}
      />
    );
  }

  const frame = frames[cursor.index + 1] ?? frames[0]!;
  const smallId = otherBoard(bigId);
  // Partners sit on opposite colors, so the other board turns around.
  const orientationOf = (id: BughouseBoardId): Side => (id === 'a' ? homeColor : other(homeColor));
  const winners = game.meta?.winners ?? [];
  const winner = winners[0] ? t(bughouseTeamLabel(winners[0])) : null;
  const title = winner ? t`${winner} won` : t({ message: 'Draw', context: 'game result' });

  const boardOf = (id: BughouseBoardId, small?: boolean) => (
    <Board8
      fen={frame.boards[id].fen}
      lastMove={frame.boards[id].lastMove}
      orientation={orientationOf(id)}
      sounds={!small}
      reserve={compact ? 16 : 0}
      className={compact ? undefined : 'w-full'}
    />
  );

  if (compact) {
    return (
      <CompactReplay board={boardOf(bigId)} game={game} title={title} controls={<ReplayControls cursor={cursor} onFlip={flip} small />} />
    );
  }

  const swapButton = (
    <button
      type="button"
      aria-label={t`Show this board big`}
      onClick={() => setBigId(smallId)}
      className="absolute inset-0 z-10 flex items-end justify-end rounded-xl p-1 outline-none focus-visible:ring-4 focus-visible:ring-ring/60"
    >
      <span className="grid size-7 place-items-center rounded-full border-2 border-ink bg-card text-foreground [&_svg]:size-4">
        <ArrowLeftRightIcon aria-hidden />
      </span>
    </button>
  );
  const boardName = (id: BughouseBoardId) => (id === 'a' ? t`Board 1` : t`Board 2`);
  const bigSide = orientationOf(bigId);
  const smallSide = orientationOf(smallId);
  const smallName = boardName(smallId);

  const moves = (
    <Panel className={cn('p-1.5', wide && 'flex min-h-0 flex-1 flex-col')}>
      <ol className={cn('flex flex-col gap-0.5 overflow-y-auto overscroll-contain', wide ? 'min-h-0' : 'max-h-56')} aria-label={t`Moves`}>
        {replay.moves.map((m, i) => (
          // A board never sees two moves by the same seat at the same instant.
          <li key={`${m.at}-${m.by}-${m.move.uci}`}>
            <button
              type="button"
              onClick={() => {
                cursor.go(i);
                setBigId(m.move.board);
              }}
              aria-current={i === cursor.index || undefined}
              className={cn(
                'flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring',
                i === cursor.index ? 'bg-primary text-ink' : 'hover:bg-white/10',
              )}
            >
              <span className="w-7 shrink-0 tabular-nums opacity-70">{i + 1}.</span>
              <span className="arcade-label w-16 shrink-0 text-[11px]">{boardName(m.move.board)}</span>
              <span className="min-w-0 flex-1 truncate">{seatPlayer(game, m.by).name}</span>
              <span className="font-display">{m.move.san}</span>
            </button>
          </li>
        ))}
      </ol>
    </Panel>
  );
  const info = (
    <>
      <ReplayResultCard game={game} title={title} illustration={winner ? 'trophy' : 'handshake'} ending={endingLine(game)} />
      {moves}
      <ShareActions game={game} chess={false} />
    </>
  );
  const smallBoard = (className: string) => (
    <div className={cn('relative shrink-0', className)}>
      {boardOf(smallId, true)}
      {swapButton}
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <GameFrame
        board={boardOf(bigId)}
        top={
          wide ? (
            <PlayerRow game={game} frame={frame} board={bigId} color={other(bigSide)} />
          ) : (
            <div className="flex items-stretch gap-2">
              <div className="min-w-0 flex-1">
                <PlayerRow game={game} frame={frame} board={bigId} color={other(bigSide)} />
              </div>
              <div className="flex w-20 shrink-0 flex-col items-center gap-1">
                {smallBoard('w-full')}
                <span className="arcade-label text-[10px] text-muted-foreground">{boardName(smallId)}</span>
              </div>
            </div>
          )
        }
        bottom={<PlayerRow game={game} frame={frame} board={bigId} color={bigSide} />}
        controls={<ReplayControls cursor={cursor} onFlip={flip} />}
        left={
          wide && (
            <div className="flex flex-col gap-2">
              <span className="arcade-label text-sm text-accent">
                <Trans>{smallName}, tap to make it big</Trans>
              </span>
              <PlayerRow game={game} frame={frame} board={smallId} color={other(smallSide)} />
              {smallBoard('w-full')}
              <PlayerRow game={game} frame={frame} board={smallId} color={smallSide} />
            </div>
          )
        }
        side={wide && info}
      />
      {!wide && <aside className="flex min-w-0 flex-col gap-3">{info}</aside>}
    </div>
  );
}
