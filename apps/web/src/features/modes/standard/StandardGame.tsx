import { Trans, useLingui } from '@lingui/react/macro';
import { type MoveInput, moveToUci, otherSide } from '@rok/rules';
import type { StandardView } from '@rok/shared';
import { Chess } from 'chess.js';
import { EqualIcon, FlagIcon, XIcon } from 'lucide-react';
import { useMemo } from 'react';
import { Board8 } from '@/boards/Board8';
import { useBoardFlipped } from '@/boards/BoardFlip';
import { railsFor, useCaptureTrays } from '@/boards/captureTrays';
import { GameFrame } from '@/boards/GameFrame';
import { useMoveKeys } from '@/boards/moveKeys';
import { positionAt, useMoveViewer } from '@/boards/moveViewer';
import { usePremove } from '@/boards/usePremove';
import { Button } from '@/ui/button';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { Tip } from '@/ui/tooltip';
import { BoardEndMarks } from '../../session/FinalMarks';
import { FlagOverlay } from '../../session/FlagOverlay';
import { CompactResult } from '../../session/ResultPanel';
import { ACTION_BUTTON, ActionRow, PAUSED_LABEL, RESIGN_BUTTON } from '../shared/GameActions';
import { usePendingWrite } from '../shared/pendingWrite';
import type { CompactViewProps, GameViewProps } from '../types';
import { UndoButton } from './UndoControls';

function useBottom(game: StandardView) {
  const side = game.you ?? 'white';
  return useBoardFlipped() ? otherSide(side) : side;
}

/** A move shown before the server confirms it. */
interface PendingMove {
  from: string;
  to: string;
  uci: string;
  fen: string;
}

/** Plays a legal move locally right away; the server's answer either confirms it or rolls it back. */
function useOptimisticMove(game: StandardView, send: GameViewProps<'standard'>['send']) {
  // Basis: the ply the move was made at. Once the game moves past it, the server's view wins.
  const { pending, run } = usePendingWrite<PendingMove>(game.moves.length);

  function onMove(move: MoveInput): boolean {
    const uci = moveToUci(move);
    if (!game.legalMoves.includes(uci)) return false;
    const chess = new Chess(game.fen);
    chess.move(move);
    const ply = game.moves.length;
    run({ from: move.from, to: move.to, uci, fen: chess.fen() }, () => send({ type: 'move', uci, ply }));
    return true;
  }

  return { shown: pending, onMove };
}

/**
 * Our moves and the queued premove. Both views run it, so a premove queued in the full view stays
 * through PiP and still plays there when our turn comes.
 */
function useStandardPlay(
  session: GameViewProps<'standard'>['session'],
  game: StandardView,
  send: GameViewProps<'standard'>['send'],
  live = true,
) {
  const { shown, onMove } = useOptimisticMove(game, send);
  const playing = live && game.you !== null && session.status === 'active';
  const premove = usePremove({ id: session.id, fen: shown?.fen ?? game.fen, myColor: game.you, onMove, enabled: playing });
  return { shown, onMove, playing, premove };
}

/**
 * Which earlier ply the viewer is looking at (move list taps, arrow keys). Moving on never jumps them
 * back: the Back to live button does.
 */
function useStandardViewer(game: StandardView) {
  const viewer = useMoveViewer(game.moves.length);
  const { viewing } = viewer;
  const position = useMemo(
    () => (viewing === null ? null : positionAt(game.initialFen, game.moves, viewing)),
    [game.initialFen, game.moves, viewing],
  );
  useMoveKeys(viewer.current, viewer.last, viewer.select);
  return {
    position,
    moves: {
      sans: game.moves.map((m) => m.san),
      current: viewer.current,
      onSelect: viewer.select,
      blackFirst: game.initialFen.split(' ')[1] === 'b',
      firstMoveNumber: Number(game.initialFen.split(' ')[5] ?? 1),
    },
    backToLive: viewer.backToLive,
  };
}

/** Board, move list, draw offers, abort and resign for classic 1v1 chess, laid out by the screen's frame. */
export function StandardGame({ session, game, send, frame }: GameViewProps<'standard'>) {
  const { t } = useLingui();
  const viewer = useStandardViewer(game);
  const { shown, onMove, playing, premove } = useStandardPlay(session, game, send, viewer.position === null);
  const bottom = useBottom(game);
  // A clock ran out: nothing but the answer to it counts until the game goes on.
  const paused = session.flagPending !== null;
  const ucis = game.moves.map((m) => m.uci);
  if (shown) ucis.push(shown.uci);
  const captures = useCaptureTrays(game.initialFen, ucis, { shownPly: viewer.position ? viewer.moves.current : null });

  return frame({
    boardTurns: bottom === 'black' ? 2 : 0,
    board: viewer.position ? (
      <Board8
        fen={viewer.position.fen}
        orientation={bottom}
        movable={null}
        lastMove={viewer.position.lastMove}
        reserve={0}
        className="w-full"
        overlay={<FlagOverlay />}
      />
    ) : (
      <Board8
        fen={shown?.fen ?? game.fen}
        orientation={bottom}
        movable={!shown && game.legalMoves.length > 0 ? game.you : null}
        onMove={onMove}
        premove={premove}
        lastMove={shown ? { from: shown.from, to: shown.to } : game.lastMove}
        flights={captures.flights}
        reserve={0}
        className="w-full"
        overlay={
          <>
            <FlagOverlay />
            <BoardEndMarks fen={game.fen} orientation={bottom} outcome={game.outcome} />
          </>
        }
      />
    ),
    moves: viewer.moves,
    rails: railsFor(captures.trays, bottom),
    backToLive: viewer.position ? viewer.backToLive : undefined,
    controls: playing && (
      <ActionRow>
        {game.canAbort && (
          <Tip label={t`Cancel the game before it gets going. Nobody wins or loses.`}>
            <Button variant="secondary" className={ACTION_BUTTON} onClick={() => void send({ type: 'abort' })}>
              <XIcon /> <Trans>Abort</Trans>
            </Button>
          </Tip>
        )}
        <Tip
          label={
            paused
              ? t(PAUSED_LABEL)
              : game.drawOffer === game.you
                ? t`Waiting for their answer`
                : t`Offer a draw: if they agree, nobody wins`
          }
        >
          <Button
            variant="secondary"
            className={ACTION_BUTTON}
            disabled={paused || game.drawOffer === game.you}
            onClick={() => void send({ type: 'draw', action: 'offer' })}
          >
            <EqualIcon /> {game.drawOffer === game.you ? <Trans>Offered</Trans> : <Trans context="button">Draw</Trans>}
          </Button>
        </Tip>
        {/* Rated games have no takebacks. */}
        {!(session.config.rated && session.config.timeControl) && <UndoButton game={game} send={send} paused={paused} />}
        <Tip label={paused ? t(PAUSED_LABEL) : t`Give up this game. Your opponent wins.`}>
          <ConfirmButton
            variant="secondary"
            className={RESIGN_BUTTON}
            disabled={paused}
            title={t`Resign?`}
            description={t`Your opponent wins this one.`}
            illustration="raisedHand"
            confirmLabel={t`Resign`}
            onConfirm={() => void send({ type: 'resign' })}
          >
            <FlagIcon /> <Trans>Resign</Trans>
          </ConfirmButton>
        </Tip>
      </ActionRow>
    ),
  });
}

/** PiP: the board at full height beside the two seats. */
export function StandardCompact({ session, game, send, Seat }: CompactViewProps<'standard'>) {
  const bottom = useBottom(game);
  const top = otherSide(bottom);
  const { shown, premove } = useStandardPlay(session, game, send);
  const { trays } = useCaptureTrays(
    game.initialFen,
    game.moves.map((m) => m.uci),
  );
  return (
    <GameFrame
      board={
        <Board8
          fen={shown?.fen ?? game.fen}
          orientation={bottom}
          premove={premove}
          lastMove={shown ? { from: shown.from, to: shown.to } : game.lastMove}
          reserve={0}
          className="w-full rounded-xl p-0.5"
          overlay={
            <>
              <FlagOverlay compact />
              <BoardEndMarks fen={game.fen} orientation={bottom} outcome={game.outcome} />
            </>
          }
        />
      }
      rails={railsFor(trays, bottom)}
      top={<Seat seatId={top} size="sm" />}
      bottom={
        <>
          <Seat seatId={bottom} size="sm" />
          <CompactResult />
        </>
      }
    />
  );
}
