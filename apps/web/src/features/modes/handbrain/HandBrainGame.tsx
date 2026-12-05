import { Trans, useLingui } from '@lingui/react/macro';
import { type MoveInput, moveToUci } from '@rok/rules';
import {
  type Color,
  HAND_BRAIN_PIECES,
  type HandBrainPiece,
  type HandBrainRole,
  type HandBrainView,
  type SessionViewOf,
} from '@rok/shared';
import { Chess } from 'chess.js';
import { BrainIcon, EqualIcon, FlagIcon, HandshakeIcon, XIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type ComponentType, type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { Board8 } from '@/boards/Board8';
import { LeadChip } from '@/boards/CaptureRail';
import { railsFor, useCaptureTrays } from '@/boards/captureTrays';
import { usePieces } from '@/boards/pieces';
import { type PremoveControl, usePremove } from '@/boards/usePremove';
import { cn } from '@/lib/utils';
import { useSettings } from '@/stores/settings';
import { Button } from '@/ui/button';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { Illustration } from '@/ui/kit/Illustration';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { Tip } from '@/ui/tooltip';
import { BoardEndMarks } from '../../session/FinalMarks';
import { FlagOverlay } from '../../session/FlagOverlay';
import { CompactResult } from '../../session/ResultPanel';
import { soloPlayer } from '../bughouse/solo';
import { ACTION_BUTTON, ActionRow, OfferBar, PAUSED_LABEL, RESIGN_BUTTON } from '../shared/GameActions';
import { usePendingWrite } from '../shared/pendingWrite';
import type { CompactViewProps, GameViewProps, SeatProps } from '../types';
import { decideHandPremove, piecesOnBoard } from './premove';
import { teamTitle } from './teamTitle';

type Send = GameViewProps<'handbrain'>['send'];
type Session = SessionViewOf<'handbrain'>;

const PIECE_LABELS: Record<HandBrainPiece, string> = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' };

const other = (color: Color): Color => (color === 'white' ? 'black' : 'white');

function PieceArt({ piece, color, className }: { piece: HandBrainPiece; color: Color; className?: string }) {
  const pieces = usePieces();
  const key = `${color === 'white' ? 'w' : 'b'}${piece.toUpperCase()}`;
  return <span className={cn('inline-block [&_svg]:size-full', className)}>{pieces[key]?.()}</span>;
}

/** Glows the squares holding pieces of the called type, so everyone sees what the hand may move. */
function calledSquares(fen: string, piece: HandBrainPiece | null): Record<string, CSSProperties> {
  if (!piece) return {};
  const chess = new Chess(fen);
  const turn = chess.turn();
  const styles: Record<string, CSSProperties> = {};
  for (const row of chess.board()) {
    for (const sq of row) {
      if (sq?.type === piece && sq.color === turn) styles[sq.square] = { boxShadow: 'inset 0 0 0 4px rgb(255 79 216 / 0.9)' };
    }
  }
  return styles;
}

/** Plays the hand's move locally right away; the server's answer confirms or rolls it back. */
function useOptimisticMove(game: HandBrainView, send: Send) {
  const { pending, run } = usePendingWrite<{ from: string; to: string; uci: string; fen: string }>(game.moves.length);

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

const DROP_FLASH_MS = 450;

/**
 * The hand's premove: one move queued during the other team's turn. It waits while the team's brain
 * picks, plays as soon as the called piece allows it, and is dropped (short red flash) when the call
 * was another piece or the move is no longer legal.
 */
function useHandPremove(game: HandBrainView, onMove: (move: MoveInput) => boolean, enabled: boolean): PremoveControl {
  const premovesOn = useSettings((s) => s.premoves);
  const color = premovesOn && enabled && game.you ? game.you.color : null;
  const [current, setCurrent] = useState<PremoveControl['current']>(null);
  const [dropped, setDropped] = useState<PremoveControl['dropped']>(null);
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;
  if (color === null && current !== null) setCurrent(null);

  const myTurn = game.turn === color;
  const legal = game.legalMoves;
  useEffect(() => {
    if (!current || !myTurn) return;
    const decision = decideHandPremove(legal, current);
    if (decision.kind === 'wait') return;
    setCurrent(null);
    if (decision.kind === 'drop' || !onMoveRef.current(decision.move)) setDropped(current);
  }, [current, myTurn, legal]);

  useEffect(() => {
    if (!dropped) return;
    const timer = window.setTimeout(() => setDropped(null), DROP_FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [dropped]);

  return { color, current, dropped, set: setCurrent };
}

/** A team as one card: both names, the shared clock, and which job the viewer has. `alone`: one player plays both jobs (2v1). */
function TeamCard({
  session,
  game,
  color,
  alone,
  Seat,
  size,
}: {
  session: Session;
  game: HandBrainView;
  color: Color;
  alone: boolean;
  Seat: ComponentType<SeatProps>;
  size: 'md' | 'lg';
}) {
  const { t } = useLingui();
  const role: HandBrainRole | null = game.you?.color === color ? game.you.role : null;
  const name = (seat: string) => {
    const s = session.seats.find((x) => x.id === `${color}-${seat}`);
    return s?.user ? { name: s.user.name, you: session.yourSeats.includes(s.id) } : null;
  };
  const side = color === 'white' ? 'White' : 'Black';
  return (
    <Seat
      seatId={role ? `${color}-${role}` : `${color}-hand`}
      size={size}
      title={teamTitle(name('brain'), alone ? null : name('hand'))}
      subtitle={alone ? t`${side} · plays alone` : `${side}${role ? ` · you're the ${role}` : ' team'}`}
    />
  );
}

/** The brain's piece buttons; only types with a legal move are enabled. */
function PiecePicker({ game, color, send, columns }: { game: HandBrainView; color: Color; send: Send; columns: 3 | 6 }) {
  const [sent, setSent] = useState<HandBrainPiece | null>(null);
  const ply = game.moves.length;
  return (
    <fieldset
      className={cn('grid w-full gap-x-2 gap-y-3', columns === 3 ? 'grid-cols-3' : 'grid-cols-6 gap-1.5')}
      aria-label="Pick a piece"
    >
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
              'press-3d arcade-edge arcade-label flex flex-col items-center justify-center gap-1 rounded-[14px] bg-muted text-[10px] outline-none [--press-depth:4px] focus-visible:ring-4 focus-visible:ring-ring/60',
              columns === 3 ? 'h-[74px]' : 'h-14',
              'disabled:opacity-35',
              picked && 'bg-pink text-ink',
            )}
          >
            <PieceArt piece={piece} color={color} className={columns === 3 ? 'size-9' : 'size-8'} />
            {columns === 3 && PIECE_LABELS[piece]}
          </motion.button>
        );
      })}
    </fieldset>
  );
}

/** During the other team's turn: the brain may call its next piece ahead. Tap again to take it back. */
function PrePickPicker({ game, color, send, columns }: { game: HandBrainView; color: Color; send: Send; columns: 3 | 6 }) {
  const { t } = useLingui();
  const [sending, setSending] = useState(false);
  const ply = game.moves.length;
  const onBoard = piecesOnBoard(game.fen, color);
  return (
    <fieldset
      className={cn('grid w-full gap-x-2 gap-y-3', columns === 3 ? 'grid-cols-3' : 'grid-cols-6 gap-1.5')}
      aria-label={t`Call a piece ahead`}
    >
      {HAND_BRAIN_PIECES.map((piece) => {
        const called = game.prePick === piece;
        return (
          <button
            key={piece}
            type="button"
            disabled={sending || !onBoard.includes(piece)}
            aria-label={PIECE_LABELS[piece]}
            aria-pressed={called}
            onClick={() => {
              setSending(true);
              void send({ type: 'prepick', piece: called ? null : piece, ply }).finally(() => setSending(false));
            }}
            className={cn(
              'press-3d arcade-edge arcade-label flex flex-col items-center justify-center gap-1 rounded-[14px] bg-muted text-[10px] outline-none [--press-depth:4px] focus-visible:ring-4 focus-visible:ring-ring/60',
              columns === 3 ? 'h-[74px]' : 'h-14',
              'disabled:opacity-35',
              called && 'bg-[rgb(155_108_255)] text-ink',
            )}
          >
            <PieceArt piece={piece} color={color} className={columns === 3 ? 'size-9' : 'size-8'} />
            {columns === 3 && PIECE_LABELS[piece]}
          </button>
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
      className="flex h-14 w-full items-center gap-3 rounded-[14px] border-3 border-ink bg-card px-3 shadow-[0_4px_0_var(--ink)]"
    >
      {art}
      <span className={cn('arcade-label min-w-0 flex-1 truncate text-sm', pulse && 'animate-pulse')}>{children}</span>
      {hint && <InfoHint>{hint}</InfoHint>}
    </motion.div>
  );
}

/** What the viewer should know or do right now: pick a piece, wait for one, or move it. `soloTeam` plays alone (2v1). */
function Tray({
  game,
  playing,
  send,
  wide,
  soloTeam,
}: {
  game: HandBrainView;
  playing: boolean;
  send: Send;
  wide: boolean;
  soloTeam: Color | null;
}) {
  const { t } = useLingui();
  if (game.outcome) return null;
  const you = game.you;
  const mine = you !== null && you.color === game.turn;
  const piece = game.pick;
  const pieceArt = piece && <PieceArt piece={piece} color={game.turn} className="size-9 shrink-0" />;
  const side = game.turn === 'white' ? 'White' : 'Black';

  if (playing && !mine && you?.role === 'brain' && !you.solo) {
    const picker = <PrePickPicker game={game} color={you.color} send={send} columns={wide ? 3 : 6} />;
    const help = (
      <Trans>
        Call your next piece now and it counts the moment they move, if it can move then. Your hand sees it and can queue a move with it.
      </Trans>
    );
    if (!wide) return picker;
    return (
      <Panel className="flex flex-col gap-3 p-4">
        <span className="flex items-center gap-1.5">
          <span className="arcade-label min-w-0 flex-1 text-sm text-accent">
            <Trans>Call ahead</Trans>
          </span>
          <InfoHint title={t`Call ahead`}>{help}</InfoHint>
        </span>
        {picker}
        <span className="text-xs font-bold text-muted-foreground">
          <Trans>Optional. Tap again to take it back.</Trans>
        </span>
      </Panel>
    );
  }

  if (playing && mine && you.role === 'brain' && !you.solo && !piece) {
    const picker = <PiecePicker game={game} color={game.turn} send={send} columns={wide ? 3 : 6} />;
    if (!wide) return picker;
    return (
      <Panel className="flex flex-col gap-3 p-4">
        <span className="arcade-label text-sm text-accent">Pick a piece</span>
        {picker}
        <span className="text-xs font-bold text-muted-foreground">Only pieces with a legal move light up.</span>
      </Panel>
    );
  }

  let content: ReactNode;
  let key: string;
  if (playing && mine && you.solo) {
    key = 'solo-move';
    content = (
      <StatusLine
        art={<Illustration name="crossedSwords" className="size-9 shrink-0" />}
        hint={t`You play alone in this 2v1, so you're brain and hand at once: just move, like in normal chess.`}
      >
        <Trans>Your move</Trans>
      </StatusLine>
    );
  } else if (playing && !mine && you?.role === 'hand' && !you.solo && game.prePick) {
    const called = PIECE_LABELS[game.prePick].toLowerCase();
    key = `prepick-${game.prePick}`;
    content = (
      <StatusLine
        art={<PieceArt piece={game.prePick} color={you.color} className="size-9 shrink-0" />}
        hint={t`Your brain called this piece ahead. You can premove: drag a ${called} now and it plays the moment it's your turn, if it's still allowed.`}
      >
        <Trans>Your brain called {called}</Trans>
      </StatusLine>
    );
  } else if (playing && mine && you.role === 'hand' && !piece) {
    key = 'wait-brain';
    content = (
      <StatusLine
        art={<Illustration name="brain" className="size-9 shrink-0 animate-wiggle" />}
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
        Move a <span className="text-pink">{PIECE_LABELS[piece].toLowerCase()}</span>!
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
  } else if (soloTeam === game.turn) {
    key = 'solo-thinking';
    content = (
      <StatusLine art={<Illustration name="crossedSwords" className="size-9 shrink-0 animate-float" />}>
        <Trans>{side} plays alone and is thinking</Trans>
      </StatusLine>
    );
  } else {
    key = 'their-pick';
    content = (
      <StatusLine art={<Illustration name="brain" className="size-9 shrink-0 animate-float" />}>
        {playing ? 'Their brain is thinking' : `${side}'s brain is thinking`}
      </StatusLine>
    );
  }
  return (
    <AnimatePresence mode="wait">
      <motion.div key={key} className="w-full">
        {content}
      </motion.div>
    </AnimatePresence>
  );
}

/** Draw and resign for the team; they rest while the game is `paused` for a clock that ran out. */
function Controls({ game, send, paused }: { game: HandBrainView; send: Send; paused: boolean }) {
  const you = game.you?.color ?? null;
  if (!paused && game.drawOffer !== null && game.drawOffer !== you) {
    return (
      <OfferBar
        icon={<HandshakeIcon className="text-star" aria-hidden />}
        actions={
          <>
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
          </>
        }
      >
        Draw?
      </OfferBar>
    );
  }
  return (
    <ActionRow>
      {game.canAbort && (
        <Tip label="Abort, nobody wins or loses">
          <Button variant="secondary" className={ACTION_BUTTON} onClick={() => void send({ type: 'abort' })}>
            <XIcon /> Abort
          </Button>
        </Tip>
      )}
      <Tip label={paused ? PAUSED_LABEL : game.drawOffer === you ? 'Draw offered' : 'Offer a draw for your team'}>
        <Button
          variant="secondary"
          className={ACTION_BUTTON}
          disabled={paused || game.drawOffer === you}
          onClick={() => void send({ type: 'draw', action: 'offer' })}
        >
          <EqualIcon /> {game.drawOffer === you ? 'Offered' : 'Draw'}
        </Button>
      </Tip>
      <ConfirmButton
        variant="secondary"
        className={RESIGN_BUTTON}
        disabled={paused}
        title="Resign for your team?"
        description="Your partner loses this one too."
        illustration="raisedHand"
        confirmLabel="Resign"
        onConfirm={() => void send({ type: 'resign' })}
      >
        <FlagIcon /> Resign
      </ConfirmButton>
    </ActionRow>
  );
}

/** "kai says: Knight!" over the board while the hand has to move that piece. */
function CalledBanner({ session, game }: { session: Session; game: HandBrainView }) {
  const piece = game.pick;
  const brain = session.seats.find((s) => s.id === `${game.turn}-brain`);
  const who = brain && session.yourSeats.includes(brain.id) ? 'You say' : `${brain?.user?.name ?? 'Brain'} says`;
  return (
    <AnimatePresence>
      {piece && !game.outcome && (
        <motion.div
          key={`${game.moves.length}-${piece}`}
          initial={{ y: 8, opacity: 0, rotate: -2, scale: 0.8 }}
          animate={{ y: 0, opacity: 1, rotate: -2, scale: 1 }}
          exit={{ opacity: 0 }}
          className="pointer-events-none absolute -top-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-[12px] border-3 border-ink bg-pink py-1 pr-3 pl-1.5 whitespace-nowrap text-ink shadow-[0_4px_0_var(--ink)]"
        >
          <span className="grid size-8 place-items-center rounded-lg bg-white/60">
            <PieceArt piece={piece} color={game.turn} className="size-7" />
          </span>
          <span className="arcade-label text-sm">
            {who}: {PIECE_LABELS[piece]}!
          </span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Both teams as cards, the board with the called piece, the brain's picker or the hand's call, and team buttons. */
export function HandBrainGame({ session, game, send, Seat, wide, frame }: GameViewProps<'handbrain'>) {
  const { t } = useLingui();
  const { shown, onMove } = useOptimisticMove(game, send);
  const playing = game.you !== null && session.status === 'active';
  const live = playing && session.flagPending === null;
  const bottom = game.you?.color ?? 'white';
  const handMoving = !shown && game.legalMoves.length > 0;
  const solo = soloPlayer(session);
  const soloTeam: Color | null = solo?.team === 'white' || solo?.team === 'black' ? solo.team : null;
  // Premoves: the 2v1 solo player like in normal chess; a hand waits for the brain's call, then plays if it fits.
  const soloPremove = usePremove({
    fen: shown?.fen ?? game.fen,
    myColor: game.you?.color ?? null,
    onMove,
    enabled: live && !!game.you?.solo,
  });
  const handPremove = useHandPremove(game, onMove, live && game.you?.role === 'hand' && !game.you.solo);
  const premove = game.you?.solo ? soloPremove : game.you?.role === 'hand' ? handPremove : undefined;
  const ucis = game.moves.map((m) => m.uci);
  if (shown) ucis.push(shown.uci);
  const captures = useCaptureTrays(game.initialFen, ucis);
  const team = (color: Color, size: 'md' | 'lg') => (
    <TeamCard session={session} game={game} color={color} alone={soloTeam === color} Seat={Seat} size={size} />
  );
  const soloName = solo?.user.name ?? '';
  const explain = (
    <span className="flex flex-col gap-2">
      <span className="flex items-center gap-2.5">
        <BrainIcon className="size-5 shrink-0 text-pink" aria-hidden />
        <span className="text-sm font-bold text-muted-foreground">The brain names a piece. The hand picks the move with that piece.</span>
        <InfoHint title="Who does what" label="What do brain and hand do?">
          The brain picks a kind of piece, like Knight. The hand then moves one piece of that kind, choosing which one and where.
        </InfoHint>
      </span>
      {solo && (
        <span className="flex items-center gap-2.5">
          <span className="text-sm font-bold text-muted-foreground">
            <Trans>2v1: {soloName} plays alone and just moves.</Trans>
          </span>
          <InfoHint title={t`2v1`} label={t`What's 2v1?`}>
            <Trans>
              With three players, the one alone on a team is brain and hand at once, so they play normal chess against the pair.
            </Trans>
          </InfoHint>
        </span>
      )}
    </span>
  );
  // While paused for a clock, the brain's picker rests too: the tray just says whose turn it is.
  const tray = <Tray game={game} playing={live} send={send} wide={wide} soloTeam={soloTeam} />;

  return frame({
    board: (
      <div className="relative size-full">
        <Board8
          fen={shown?.fen ?? game.fen}
          orientation={bottom}
          movable={handMoving ? game.turn : null}
          legalMoves={handMoving ? game.legalMoves : undefined}
          onMove={onMove}
          premove={premove}
          lastMove={shown ? { from: shown.from, to: shown.to } : game.lastMove}
          flights={captures.flights}
          squareStyles={shown || game.outcome ? undefined : calledSquares(game.fen, game.pick)}
          reserve={0}
          className="w-full"
          overlay={
            <>
              <FlagOverlay />
              <BoardEndMarks fen={game.fen} orientation={bottom} outcome={game.outcome} />
            </>
          }
        />
        <CalledBanner session={session} game={game} />
      </div>
    ),
    rails: railsFor(captures.trays, bottom),
    top: !wide && team(other(bottom), 'md'),
    bottom: !wide && (
      <div className="flex flex-col gap-2.5">
        {team(bottom, 'md')}
        {tray}
      </div>
    ),
    left: (
      <>
        {team(other(bottom), 'md')}
        {team(bottom, 'md')}
        <Panel className="px-4 py-3">{explain}</Panel>
      </>
    ),
    side: <div className="flex flex-1 flex-col justify-center">{tray}</div>,
    controls: playing && <Controls game={game} send={send} paused={session.flagPending !== null} />,
  });
}

/** PiP: the board, both teams' seats and the called piece. */
export function HandBrainCompact({ session, game, Seat }: CompactViewProps<'handbrain'>) {
  const bottom = game.you?.color ?? 'white';
  const soloTeam = soloPlayer(session)?.team ?? null;
  const { trays } = useCaptureTrays(
    game.initialFen,
    game.moves.map((m) => m.uci),
  );
  const seats = (color: Color) => (
    <div className="flex items-center gap-1">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {soloTeam !== color && <Seat seatId={`${color}-brain`} size="sm" />}
        <Seat seatId={`${color}-hand`} size="sm" />
      </div>
      {trays[color].lead > 0 && <LeadChip lead={trays[color].lead} />}
    </div>
  );
  return (
    <div className="flex h-full items-center gap-2 p-1">
      <div className="h-full shrink-0">
        <Board8
          fen={game.fen}
          orientation={bottom}
          lastMove={game.lastMove}
          reserve={12}
          className="max-h-full w-auto rounded-xl p-0.5"
          overlay={
            <>
              <FlagOverlay compact />
              <BoardEndMarks fen={game.fen} orientation={bottom} outcome={game.outcome} />
            </>
          }
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-1 self-stretch py-1">
        {seats(other(bottom))}
        {!game.outcome && (game.pick || soloTeam !== game.turn) && (
          <div className="arcade-label flex items-center justify-center gap-1 text-xs">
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
        <CompactResult />
        {seats(bottom)}
      </div>
    </div>
  );
}
