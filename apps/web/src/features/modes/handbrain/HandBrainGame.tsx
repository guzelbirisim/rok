import { type MoveInput, moveToUci } from '@chessdc/rules';
import { type Color, HAND_BRAIN_PIECES, type HandBrainPiece, type HandBrainRole, type HandBrainView } from '@chessdc/shared';
import { Chess } from 'chess.js';
import { FlagIcon, HandshakeIcon, XIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type ComponentType, type CSSProperties, type ReactNode, useState } from 'react';
import { defaultPieces } from 'react-chessboard';
import { Board8 } from '@/boards/Board8';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { Illustration } from '@/ui/kit/Illustration';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Tip } from '@/ui/tooltip';
import { usePendingWrite } from '../shared/pendingWrite';
import type { CompactViewProps, GameViewProps, SeatProps } from '../types';

type Send = GameViewProps<'handbrain'>['send'];

const PIECE_LABELS: Record<HandBrainPiece, string> = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' };

const ROLE_ART = { brain: 'brain', hand: 'raisedHand' } as const;

/** Seat row above or below the board, gap included. */
const ROW_PX = 52;
/** The pick/status tray under the board, gap included. */
const TRAY_PX = 84;
const CONTROLS_PX = 48;

const other = (color: Color): Color => (color === 'white' ? 'black' : 'white');

function PieceArt({ piece, color, className }: { piece: HandBrainPiece; color: Color; className?: string }) {
  const key = `${color === 'white' ? 'w' : 'b'}${piece.toUpperCase()}`;
  return <span className={cn('inline-block', className)}>{defaultPieces[key]?.()}</span>;
}

/** Glows the squares holding pieces of the called type, so everyone sees what the hand may move. */
function calledSquares(fen: string, piece: HandBrainPiece | null): Record<string, CSSProperties> {
  if (!piece) return {};
  const chess = new Chess(fen);
  const turn = chess.turn();
  const styles: Record<string, CSSProperties> = {};
  for (const row of chess.board()) {
    for (const sq of row) {
      if (sq?.type === piece && sq.color === turn) styles[sq.square] = { boxShadow: 'inset 0 0 0 4px rgb(255 210 63 / 0.85)' };
    }
  }
  return styles;
}

/** Plays the hand's move locally right away; the server's answer confirms or rolls it back. */
function useOptimisticMove(game: HandBrainView, send: Send) {
  const { pending, run } = usePendingWrite<{ from: string; to: string; fen: string }>(game.moves.length);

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

function RoleSeat({
  seatId,
  seatRole,
  Seat,
  size = 'sm',
}: {
  seatId: string;
  seatRole: HandBrainRole;
  Seat: ComponentType<SeatProps>;
  size?: 'sm' | 'md';
}) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1">
      <Tip label={seatRole === 'brain' ? 'Brain: picks the piece' : 'Hand: moves it'}>
        <Illustration name={ROLE_ART[seatRole]} className="size-7 shrink-0" alt={seatRole === 'brain' ? 'Brain' : 'Hand'} />
      </Tip>
      <Seat seatId={seatId} size={size} className="min-w-0 flex-1" />
    </div>
  );
}

function TeamRow({ color, Seat, explain }: { color: Color; Seat: ComponentType<SeatProps>; explain?: boolean }) {
  return (
    <div className="flex h-11 w-full max-w-2xl items-center gap-2">
      <RoleSeat seatId={`${color}-brain`} seatRole="brain" Seat={Seat} />
      <RoleSeat seatId={`${color}-hand`} seatRole="hand" Seat={Seat} />
      {explain && (
        <InfoHint title="Who does what" label="What do brain and hand do?">
          The brain picks a kind of piece, like Knight. The hand then moves one piece of that kind, choosing which one and where.
        </InfoHint>
      )}
    </div>
  );
}

/** The brain's big piece buttons; only types with a legal move are enabled. */
function PiecePicker({ game, color, send, wide }: { game: HandBrainView; color: Color; send: Send; wide: boolean }) {
  const [sent, setSent] = useState<HandBrainPiece | null>(null);
  const ply = game.moves.length;
  return (
    <fieldset className={cn('grid w-full gap-1.5', wide ? 'grid-cols-3' : 'grid-cols-6')} aria-label="Pick a piece">
      {wide && (
        <legend className="mb-2 flex items-center gap-2 font-display text-lg font-semibold">
          <Illustration name="brain" className="size-8" /> Pick a piece
        </legend>
      )}
      {HAND_BRAIN_PIECES.map((piece, i) => {
        const picked = sent === piece;
        return (
          <motion.button
            key={piece}
            type="button"
            initial={{ y: 10, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: i * 0.03 }}
            disabled={!picked && (sent !== null || !game.pickable.includes(piece))}
            aria-label={PIECE_LABELS[piece]}
            aria-pressed={picked}
            onClick={() => {
              if (sent) return;
              setSent(piece);
              void send({ type: 'pick', piece, ply }).then((ok) => !ok && setSent(null));
            }}
            className={cn(
              'press-3d flex h-16 flex-col items-center justify-center rounded-2xl bg-(--tint)/25 pt-1 font-display text-[11px] font-semibold outline-none [--press-depth:4px] [--press-edge:color-mix(in_oklab,var(--tint)_55%,black)] focus-visible:ring-4 focus-visible:ring-ring/60',
              'disabled:bg-muted disabled:opacity-40 disabled:[--press-edge:var(--muted)]',
              picked && 'bg-(--tint) text-background',
            )}
          >
            <PieceArt piece={piece} color={color} className="size-9" />
            {PIECE_LABELS[piece]}
          </motion.button>
        );
      })}
    </fieldset>
  );
}

function StatusLine({ art, children, pulse, hint }: { art: ReactNode; children: ReactNode; pulse?: boolean; hint?: ReactNode }) {
  return (
    <motion.div
      initial={{ scale: 0.9, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{ scale: 0.9, opacity: 0 }}
      className="flex h-16 w-full items-center justify-center gap-3 rounded-2xl bg-surface-2 px-3 font-display text-lg font-semibold"
    >
      {art}
      <span className={cn('min-w-0 truncate', pulse && 'animate-pulse')}>{children}</span>
      {hint && <InfoHint>{hint}</InfoHint>}
    </motion.div>
  );
}

/** What the viewer should know or do right now. */
function Tray({ game, playing, send, wide }: { game: HandBrainView; playing: boolean; send: Send; wide: boolean }) {
  if (game.outcome) return null;
  const you = game.you;
  const mine = you !== null && you.color === game.turn;
  const piece = game.pick;
  const pieceArt = piece && <PieceArt piece={piece} color={game.turn} className="size-11" />;
  const side = game.turn === 'white' ? 'White' : 'Black';

  let content: ReactNode;
  let key: string;
  if (playing && mine && you.role === 'brain' && !piece) {
    key = 'pick';
    content = <PiecePicker game={game} color={game.turn} send={send} wide={wide} />;
  } else if (playing && mine && you.role === 'hand' && !piece) {
    key = 'wait-brain';
    content = (
      <StatusLine
        art={<Illustration name="brain" className="size-11 animate-wiggle" />}
        pulse
        hint="Your brain is choosing which kind of piece you move. Then it's your turn to pick the move."
      >
        Waiting for your brain
      </StatusLine>
    );
  } else if (playing && mine && you.role === 'hand' && piece) {
    key = 'move';
    content = (
      <StatusLine
        art={pieceArt}
        hint="You choose which one and where. Only moves with that kind of piece work, and they light up when you tap."
      >
        Move a <span className="text-(--tint)">{PIECE_LABELS[piece].toLowerCase()}</span>!
      </StatusLine>
    );
  } else if (playing && mine && piece) {
    key = 'called';
    content = <StatusLine art={pieceArt}>You said {PIECE_LABELS[piece].toLowerCase()}. Hand's turn!</StatusLine>;
  } else if (piece) {
    key = 'their-move';
    content = (
      <StatusLine art={pieceArt}>
        {side} called {PIECE_LABELS[piece].toLowerCase()}
      </StatusLine>
    );
  } else {
    key = 'their-pick';
    content = (
      <StatusLine art={<Illustration name="brain" className="size-11 animate-float" />}>
        {playing ? 'Their brain is thinking' : `${side}'s brain is thinking`}
      </StatusLine>
    );
  }
  return (
    <div className={cn('flex w-full max-w-md items-center', !wide && 'h-[76px]')}>
      <AnimatePresence mode="wait">
        <motion.div key={key} className="w-full">
          {content}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function Controls({ game, send }: { game: HandBrainView; send: Send }) {
  const you = game.you?.color ?? null;
  const theirOffer = game.drawOffer !== null && game.drawOffer !== you;
  return (
    <div className="flex h-10 w-full max-w-md items-center justify-center gap-2">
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
          <Tip label={game.drawOffer === you ? 'Draw offered' : 'Offer a draw for your team'}>
            <Button
              size="sm"
              variant="secondary"
              disabled={game.drawOffer === you}
              onClick={() => void send({ type: 'draw', action: 'offer' })}
            >
              <HandshakeIcon /> {game.drawOffer === you ? 'Offered' : 'Draw'}
            </Button>
          </Tip>
          <ConfirmButton
            size="sm"
            variant="secondary"
            title="Resign for your team?"
            description="Your partner loses this one too."
            illustration="raisedHand"
            confirmLabel="Resign"
            onConfirm={() => void send({ type: 'resign' })}
          >
            <FlagIcon /> Resign
          </ConfirmButton>
        </>
      )}
    </div>
  );
}

/** Both teams with role badges, the board, the brain's piece picker or the hand's call, and team controls. */
export function HandBrainGame({ session, game, send, Seat, reserve }: GameViewProps<'handbrain'>) {
  const { shown, onMove } = useOptimisticMove(game, send);
  // Wide screens keep the tray beside the board, so the board gets the height.
  const wide = useMediaQuery('(min-width: 1024px)');
  const playing = game.you !== null && session.status === 'active';
  const bottom = game.you?.color ?? 'white';
  const handMoving = !shown && game.legalMoves.length > 0;
  const below = wide ? 0 : (game.outcome ? 0 : TRAY_PX) + (playing ? CONTROLS_PX : 0);
  const actions = (
    <>
      <Tray game={game} playing={playing} send={send} wide={wide} />
      {playing && <Controls game={game} send={send} />}
    </>
  );

  return (
    <div className="flex w-full items-center justify-center gap-6">
      <div className="flex min-w-0 flex-1 flex-col items-center gap-2">
        <TeamRow color={other(bottom)} Seat={Seat} />
        <Board8
          fen={shown?.fen ?? game.fen}
          orientation={bottom}
          movable={handMoving ? game.turn : null}
          legalMoves={handMoving ? game.legalMoves : undefined}
          onMove={onMove}
          lastMove={shown ? { from: shown.from, to: shown.to } : game.lastMove}
          squareStyles={shown || game.outcome ? undefined : calledSquares(game.fen, game.pick)}
          reserve={reserve + 2 * ROW_PX + below}
        />
        <TeamRow color={bottom} Seat={Seat} explain />
        {!wide && actions}
      </div>
      {wide && <aside className="flex w-80 shrink-0 flex-col items-center gap-3">{actions}</aside>}
    </div>
  );
}

/** PiP: the board, both teams' seats and the called piece. */
export function HandBrainCompact({ game, Seat }: CompactViewProps<'handbrain'>) {
  const bottom = game.you?.color ?? 'white';
  const seats = (color: Color) => (
    <div className="flex flex-col gap-1">
      <Seat seatId={`${color}-brain`} size="sm" />
      <Seat seatId={`${color}-hand`} size="sm" />
    </div>
  );
  return (
    <div className="flex h-full items-center gap-2 p-1">
      <div className="h-full shrink-0">
        <Board8 fen={game.fen} orientation={bottom} lastMove={game.lastMove} reserve={12} className="max-h-full w-auto rounded-xl p-0.5" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-1 self-stretch py-1">
        {seats(other(bottom))}
        {!game.outcome && (
          <div className="flex items-center justify-center gap-1 font-display text-sm font-semibold">
            {game.pick ? (
              <>
                <PieceArt piece={game.pick} color={game.turn} className="size-6" />
                {PIECE_LABELS[game.pick]}
              </>
            ) : (
              <>
                <Illustration name="brain" className="size-6" />
                Picking
              </>
            )}
          </div>
        )}
        {seats(bottom)}
      </div>
    </div>
  );
}
