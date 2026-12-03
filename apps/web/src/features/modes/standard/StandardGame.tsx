import { type MoveInput, moveToUci } from '@rok/rules';
import type { StandardView } from '@rok/shared';
import { Chess } from 'chess.js';
import { FlagIcon, HandshakeIcon, RadioIcon, XIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { Board8 } from '@/boards/Board8';
import { GameFrame } from '@/boards/GameFrame';
import { usePremove } from '@/boards/usePremove';
import { Button } from '@/ui/button';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { Tip } from '@/ui/tooltip';
import { usePendingWrite } from '../shared/pendingWrite';
import type { CompactViewProps, GameViewProps } from '../types';
import { UndoButton, UndoOfferBar, useUndoNotice } from './UndoControls';

/** A move shown before the server confirms it. */
interface PendingMove {
  from: string;
  to: string;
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
    run({ from: move.from, to: move.to, fen: chess.fen() }, () => send({ type: 'move', uci, ply }));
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
  const { shown, onMove } = useOptimisticMove(game, send);
  const viewer = useMoveViewer(game);
  const playing = game.you !== null && session.status === 'active';
  const premove = usePremove({ fen: shown?.fen ?? game.fen, myColor: game.you, onMove, enabled: playing });
  const theirOffer = playing && game.drawOffer !== null && game.drawOffer !== game.you;
  const theirUndo = playing && game.undoOffer !== null && game.undoOffer !== game.you;
  const opponentName = session.seats.find((s) => s.id !== game.you && s.user)?.user?.name ?? 'Your opponent';
  useUndoNotice(game, opponentName);

  return frame({
    board: viewer.position ? (
      <Board8
        fen={viewer.position.fen}
        orientation={game.you ?? 'white'}
        movable={null}
        lastMove={viewer.position.lastMove}
        reserve={0}
        className="w-full"
      />
    ) : (
      <Board8
        fen={shown?.fen ?? game.fen}
        orientation={game.you ?? 'white'}
        movable={!shown && game.legalMoves.length > 0 ? game.you : null}
        onMove={onMove}
        premove={premove}
        lastMove={shown ? { from: shown.from, to: shown.to } : game.lastMove}
        reserve={0}
        className="w-full"
      />
    ),
    moves: viewer.moves,
    controls: viewer.position ? (
      <div className="flex h-12 w-full max-w-md items-center justify-center">
        <Button size="sm" onClick={viewer.backToLive}>
          <RadioIcon /> {session.status === 'active' ? 'Back to live' : 'Back to the end'}
        </Button>
      </div>
    ) : (
      playing && (
        // Four buttons only fit a phone without their icons.
        <div className="flex h-12 w-full max-w-md items-center justify-center gap-2 max-[420px]:gap-1.5 max-[420px]:[&_button]:px-2.5 max-[420px]:[&_button_svg]:hidden">
          {theirUndo ? (
            <UndoOfferBar game={game} send={send} name={opponentName} />
          ) : theirOffer ? (
            <motion.div
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="flex items-center gap-2 rounded-2xl bg-surface-2 py-1 pr-1 pl-3"
            >
              <HandshakeIcon className="size-5 text-candy-yellow" aria-hidden />
              <span className="font-display font-semibold">Accept a draw?</span>
              <Button size="sm" onClick={() => void send({ type: 'draw', action: 'accept', offerId: game.drawOfferId ?? undefined })}>
                Yes
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void send({ type: 'draw', action: 'decline', offerId: game.drawOfferId ?? undefined })}
              >
                No
              </Button>
            </motion.div>
          ) : (
            <>
              {game.canAbort && (
                <Tip label="Cancel the game before it gets going. Nobody wins or loses.">
                  <Button size="sm" variant="secondary" onClick={() => void send({ type: 'abort' })}>
                    <XIcon /> Abort
                  </Button>
                </Tip>
              )}
              <UndoButton game={game} send={send} />
              <Tip label={game.drawOffer === game.you ? 'Waiting for their answer' : 'Offer a draw: if they agree, nobody wins'}>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={game.drawOffer === game.you}
                  onClick={() => void send({ type: 'draw', action: 'offer' })}
                >
                  <HandshakeIcon /> {game.drawOffer === game.you ? 'Offered' : 'Draw'}
                </Button>
              </Tip>
              <Tip label="Give up this game. Your opponent wins.">
                <ConfirmButton
                  size="sm"
                  variant="secondary"
                  title="Resign?"
                  description="Your opponent wins this one."
                  illustration="raisedHand"
                  confirmLabel="Resign"
                  onConfirm={() => void send({ type: 'resign' })}
                >
                  <FlagIcon /> Resign
                </ConfirmButton>
              </Tip>
            </>
          )}
        </div>
      )
    ),
  });
}

/** PiP: the board at full height beside the two seats. */
export function StandardCompact({ game, Seat }: CompactViewProps<'standard'>) {
  const top = game.you === 'black' ? 'white' : 'black';
  const bottom = top === 'white' ? 'black' : 'white';
  return (
    <GameFrame
      board={
        <Board8 fen={game.fen} orientation={game.you ?? 'white'} lastMove={game.lastMove} reserve={0} className="w-full rounded-xl p-0.5" />
      }
      top={<Seat seatId={top} size="sm" />}
      bottom={<Seat seatId={bottom} size="sm" />}
    />
  );
}
