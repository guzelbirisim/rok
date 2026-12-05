import { Trans, useLingui } from '@lingui/react/macro';
import type { Side } from '@rok/rules';
import type { HandBrainPiece } from '@rok/shared';
import { useCallback, useMemo, useState } from 'react';
import { Board8 } from '@/boards/Board8';
import { railsFor, useCaptureTrays } from '@/boards/captureTrays';
import { GameFrame } from '@/boards/GameFrame';
import { MoveList } from '@/boards/MoveList';
import { usePieces } from '@/boards/pieces';
import { sideOf } from '@/features/games/gameView';
import { CompactReplay, endingLine, ReplayControls, ReplayPlayerRow, ReplayResultCard } from '@/features/replay/ReplayKit';
import { buildReplay } from '@/features/replay/replay';
import { ShareActions } from '@/features/replay/ShareActions';
import { useReplayCursor } from '@/features/replay/useReplayCursor';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { useSession } from '@/stores/session';
import { Panel } from '@/ui/kit/Panel';
import type { ReplayViewProps } from '../types';
import { PIECE_LABELS } from './pieces';
import { callsPerMove } from './replayCalls';

/** Wide enough for the result and moves beside the board. */
const WIDE = '(min-width: 1024px)';

function PieceArt({ piece, color }: { piece: HandBrainPiece; color: Side }) {
  const pieces = usePieces();
  return (
    <span className="inline-block size-6 shrink-0 [&_svg]:size-full">
      {pieces[`${color === 'white' ? 'w' : 'b'}${piece.toUpperCase()}`]?.()}
    </span>
  );
}

/**
 * A stored Hand and brain game: the moves like any chess replay, plus what each brain called before
 * every move (a 2v1 solo player just moved). Games stored before calls were kept show the moves only.
 */
export function HandBrainReplay({ game, replay }: ReplayViewProps<'handbrain'>) {
  const { t } = useLingui();
  const me = useSession((s) => s.user);
  const built = useMemo(() => buildReplay(game), [game]);
  const calls = useMemo(() => (replay ? callsPerMove(replay) : null), [replay]);
  const [orientation, setOrientation] = useState<Side>(() => (me && sideOf(game, me.id) === 'black' ? 'black' : 'white'));
  const flip = useCallback(() => setOrientation((o) => (o === 'white' ? 'black' : 'white')), []);
  const cursor = useReplayCursor(built.sans.length, flip);
  const frame = built.frames[cursor.index + 1] ?? built.frames[0]!;
  const compact = useIsCompact();
  const wide = useMediaQuery(WIDE);
  const { trays } = useCaptureTrays(game.initialFen, game.moves, { shownPly: cursor.index });

  // The call before the shown move, and whose side made it.
  const call = cursor.index >= 0 ? (calls?.[cursor.index] ?? null) : null;
  const mover: Side = frame.fen.split(' ')[1] === 'w' ? 'black' : 'white';
  const piece = call ? t(PIECE_LABELS[call.piece]) : '';
  const callText = call ? (call.called ? t`Brain called ${piece}` : t`Played alone: ${piece}`) : null;

  const board = (
    <Board8
      fen={frame.fen}
      lastMove={frame.lastMove}
      orientation={orientation}
      reserve={compact ? 16 : 0}
      className={compact ? undefined : 'w-full'}
    />
  );
  // The call sits with the replay buttons, not over the board, where it would hide the far rank.
  const callChip = call && callText && (
    <span className="flex h-9 items-center gap-1.5 rounded-[12px] border-3 border-ink bg-pink py-1 pr-3 pl-1.5 whitespace-nowrap text-ink shadow-[0_3px_0_var(--ink)]">
      <PieceArt piece={call.piece} color={mover} />
      <span className="arcade-label text-xs">{callText}</span>
    </span>
  );
  const top: Side = orientation === 'white' ? 'black' : 'white';

  if (compact) {
    return <CompactReplay board={board} game={game} controls={<ReplayControls cursor={cursor} onFlip={flip} small />} />;
  }

  const moves = (
    <Panel className={cn('p-1.5', wide && 'flex min-h-0 flex-1 flex-col')}>
      <MoveList
        sans={built.sans}
        current={cursor.index}
        onSelect={cursor.go}
        blackFirst={built.blackFirst}
        firstMoveNumber={built.firstMoveNumber}
        className={wide ? 'min-h-0' : 'max-h-56'}
      />
    </Panel>
  );
  const info = (
    <>
      <ReplayResultCard game={game} ending={endingLine(game)} review />
      {!calls && (
        <p className="text-sm font-semibold text-muted-foreground">
          <Trans>This game was played before the brains' calls were kept, so only the moves show.</Trans>
        </p>
      )}
      {moves}
      <ShareActions game={game} />
    </>
  );
  return (
    <div className="flex flex-col gap-4">
      <GameFrame
        board={board}
        rails={railsFor(trays, orientation)}
        top={<ReplayPlayerRow player={game[top]} color={top} result={game.result} />}
        bottom={<ReplayPlayerRow player={game[orientation]} color={orientation} result={game.result} />}
        controls={
          <div className="flex w-full flex-col items-center gap-2">
            {/* Always the same height, so the board doesn't jump when the first call shows. */}
            {calls && <div className="flex h-9 items-center justify-center">{callChip}</div>}
            <ReplayControls cursor={cursor} onFlip={flip} />
          </div>
        }
        side={wide && info}
      />
      {!wide && <aside className="flex min-w-0 flex-col gap-3">{info}</aside>}
    </div>
  );
}
