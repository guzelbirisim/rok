import { Trans, useLingui } from '@lingui/react/macro';
import { type MoveInput, moveToUci } from '@rok/rules';
import type { StandardView } from '@rok/shared';
import { Chess } from 'chess.js';
import { EqualIcon, FlagIcon, HandshakeIcon, RadioIcon, XIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Board8 } from '@/boards/Board8';
import { railsFor, useCaptureTrays } from '@/boards/captureTrays';
import { GameFrame } from '@/boards/GameFrame';
import { usePremove } from '@/boards/usePremove';
import { Button } from '@/ui/button';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { Tip } from '@/ui/tooltip';
import { BoardEndMarks } from '../../session/FinalMarks';
import { FlagOverlay } from '../../session/FlagOverlay';
import { CompactResult } from '../../session/ResultPanel';
import { ACTION_BUTTON, ActionRow, OfferBar, PAUSED_LABEL, RESIGN_BUTTON } from '../shared/GameActions';
import { usePendingWrite } from '../shared/pendingWrite';
import type { CompactViewProps, GameViewProps } from '../types';
import { UndoButton, UndoOfferBar, useUndoNotice } from './UndoControls';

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

/** The position after ply `index` (-1 = the start), replayed from the game's UCI moves. */
function positionAt(game: StandardView, index: number): { fen: string; lastMove: { from: string; to: string } | null } {
  const chess = new Chess(game.initialFen);
  for (const move of game.moves.slice(0, index + 1)) chess.move(move.uci);
  const last = index >= 0 ? game.moves[index] : undefined;
  return { fen: chess.fen(), lastMove: last ? { from: last.uci.slice(0, 2), to: last.uci.slice(2, 4) } : null };
}

/** Which earlier ply the viewer is looking at; null = the live position. Moving on never jumps them back. */
function useMoveViewer(game: StandardView) {
  const [picked, setPicked] = useState<number | null>(null);
  const last = game.moves.length - 1;
  const viewing = picked !== null && picked < last ? picked : null;
  const position = useMemo(() => (viewing === null ? null : positionAt(game, viewing)), [game, viewing]);
  return {
    position,
    moves: {
      sans: game.moves.map((m) => m.san),
      current: viewing ?? last,
      onSelect: (index: number) => setPicked(index >= last ? null : index),
      blackFirst: game.initialFen.split(' ')[1] === 'b',
      firstMoveNumber: Number(game.initialFen.split(' ')[5] ?? 1),
    },
    backToLive: () => setPicked(null),
  };
}

/** Board, move list, draw offers, abort and resign for classic 1v1 chess, laid out by the screen's frame. */
export function StandardGame({ session, game, send, frame }: GameViewProps<'standard'>) {
  const { t } = useLingui();
  const { shown, onMove } = useOptimisticMove(game, send);
  const viewer = useMoveViewer(game);
  const playing = game.you !== null && session.status === 'active';
  const premove = usePremove({ fen: shown?.fen ?? game.fen, myColor: game.you, onMove, enabled: playing });
  // A clock ran out: nothing but the answer to it counts until the game goes on.
  const paused = session.flagPending !== null;
  const theirOffer = playing && !paused && game.drawOffer !== null && game.drawOffer !== game.you;
  const theirUndo = playing && !paused && game.undoOffer !== null && game.undoOffer !== game.you;
  const opponentName = session.seats.find((s) => s.id !== game.you && s.user)?.user?.name ?? t`Your opponent`;
  useUndoNotice(game, opponentName);
  const ucis = game.moves.map((m) => m.uci);
  if (shown) ucis.push(shown.uci);
  const captures = useCaptureTrays(game.initialFen, ucis, { shownPly: viewer.position ? viewer.moves.current : null });

  return frame({
    board: viewer.position ? (
      <Board8
        fen={viewer.position.fen}
        orientation={game.you ?? 'white'}
        movable={null}
        lastMove={viewer.position.lastMove}
        reserve={0}
        className="w-full"
        overlay={<FlagOverlay />}
      />
    ) : (
      <Board8
        fen={shown?.fen ?? game.fen}
        orientation={game.you ?? 'white'}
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
            <BoardEndMarks fen={game.fen} orientation={game.you ?? 'white'} outcome={game.outcome} />
          </>
        }
      />
    ),
    moves: viewer.moves,
    rails: railsFor(captures.trays, game.you ?? 'white'),
    controls: viewer.position ? (
      <ActionRow>
        <Button variant="accent" className={ACTION_BUTTON} onClick={viewer.backToLive}>
          <RadioIcon /> {session.status === 'active' ? <Trans>Back to live</Trans> : <Trans>Back to the end</Trans>}
        </Button>
      </ActionRow>
    ) : (
      playing &&
      (theirUndo ? (
        <UndoOfferBar game={game} send={send} name={opponentName} />
      ) : theirOffer ? (
        <OfferBar
          icon={<HandshakeIcon className="text-star" aria-hidden />}
          actions={
            <>
              <Button size="sm" onClick={() => void send({ type: 'draw', action: 'accept', offerId: game.drawOfferId ?? undefined })}>
                <Trans>Yes</Trans>
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void send({ type: 'draw', action: 'decline', offerId: game.drawOfferId ?? undefined })}
              >
                <Trans>No</Trans>
              </Button>
            </>
          }
        >
          <Trans>Accept a draw?</Trans>
        </OfferBar>
      ) : (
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
          <UndoButton game={game} send={send} paused={paused} />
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
      ))
    ),
  });
}

/** PiP: the board at full height beside the two seats. */
export function StandardCompact({ game, Seat }: CompactViewProps<'standard'>) {
  const top = game.you === 'black' ? 'white' : 'black';
  const bottom = top === 'white' ? 'black' : 'white';
  const { trays } = useCaptureTrays(
    game.initialFen,
    game.moves.map((m) => m.uci),
  );
  return (
    <GameFrame
      board={
        <Board8
          fen={game.fen}
          orientation={game.you ?? 'white'}
          lastMove={game.lastMove}
          reserve={0}
          className="w-full rounded-xl p-0.5"
          overlay={
            <>
              <FlagOverlay compact />
              <BoardEndMarks fen={game.fen} orientation={game.you ?? 'white'} outcome={game.outcome} />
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
