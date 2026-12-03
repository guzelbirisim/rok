import { type MoveInput, moveToUci } from '@chessdc/rules';
import type { StandardView } from '@chessdc/shared';
import { Chess } from 'chess.js';
import { FlagIcon, HandshakeIcon, XIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { Board8 } from '@/boards/Board8';
import { GameFrame } from '@/boards/GameFrame';
import { Button } from '@/ui/button';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { Tip } from '@/ui/tooltip';
import { usePendingWrite } from '../shared/pendingWrite';
import type { CompactViewProps, GameViewProps } from '../types';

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

/** Board, draw offers, abort and resign for classic 1v1 chess, laid out by the screen's frame. */
export function StandardGame({ session, game, send, frame }: GameViewProps<'standard'>) {
  const { shown, onMove } = useOptimisticMove(game, send);
  const playing = game.you !== null && session.status === 'active';
  const theirOffer = playing && game.drawOffer !== null && game.drawOffer !== game.you;

  return frame({
    board: (
      <Board8
        fen={shown?.fen ?? game.fen}
        orientation={game.you ?? 'white'}
        movable={!shown && game.legalMoves.length > 0 ? game.you : null}
        onMove={onMove}
        lastMove={shown ? { from: shown.from, to: shown.to } : game.lastMove}
        reserve={0}
        className="w-full"
      />
    ),
    controls: playing && (
      <div className="flex h-12 w-full max-w-md items-center justify-center gap-2">
        {theirOffer ? (
          <motion.div
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="flex items-center gap-2 rounded-2xl bg-surface-2 py-1 pr-1 pl-3"
          >
            <HandshakeIcon className="size-5 text-candy-yellow" aria-hidden />
            <span className="font-display font-semibold">Draw?</span>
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
              <Tip label="Abort, nobody wins or loses">
                <Button size="sm" variant="secondary" onClick={() => void send({ type: 'abort' })}>
                  <XIcon /> Abort
                </Button>
              </Tip>
            )}
            <Tip label={game.drawOffer === game.you ? 'Draw offered' : 'Offer a draw'}>
              <Button
                size="sm"
                variant="secondary"
                disabled={game.drawOffer === game.you}
                onClick={() => void send({ type: 'draw', action: 'offer' })}
              >
                <HandshakeIcon /> {game.drawOffer === game.you ? 'Offered' : 'Draw'}
              </Button>
            </Tip>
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
          </>
        )}
      </div>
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
