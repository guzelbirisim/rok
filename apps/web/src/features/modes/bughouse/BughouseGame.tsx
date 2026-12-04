import type { MoveInput, Side } from '@rok/rules';
import { moveToUci } from '@rok/rules';
import type { BughouseBoardId, BughouseBoardView, BughouseHint, BughouseView, DropRole } from '@rok/shared';
import { Chess } from 'chess.js';
import { ArrowLeftRightIcon, FlagIcon, HourglassIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type ComponentType, type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Board8 } from '@/boards/Board8';
import { DragGhost, type DropControl, DropLayer, Pocket, useDropControl } from '@/boards/Pocket';
import { fenAfterDrop } from '@/boards/pocketFen';
import { usePremove } from '@/boards/usePremove';
import { playSound } from '@/lib/sound';
import { useElementSize } from '@/lib/useElementSize';
import { cn } from '@/lib/utils';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { TipBanner } from '@/ui/kit/HelpSheet';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { Tip } from '@/ui/tooltip';
import { BoardEndMarks } from '../../session/FinalMarks';
import { FlagOverlay } from '../../session/FlagOverlay';
import { bughouseBoardOutcome } from '../../session/finalPosition';
import { CompactResult } from '../../session/ResultPanel';
import { useSeatContext } from '../../session/Seat';
import { PAUSED_LABEL, RESIGN_BUTTON } from '../shared/GameActions';
import type { CompactViewProps, GameViewProps, SeatProps } from '../types';
import { HintArt, HintChips, hintText } from './hints';

type Send = GameViewProps<'bughouse'>['send'];

const other = (side: Side): Side => (side === 'white' ? 'black' : 'white');

/** A move or drop on the viewer's board shown before the server confirms it. */
interface Pending {
  ply: number;
  fen: string;
  lastMove: { from: string; to: string };
  drop: DropRole | null;
}

const PROMOTED: CSSProperties = { boxShadow: 'inset 0 0 0 3px rgb(255 225 77 / 0.85)' };

function promotedStyles(board: BughouseBoardView): Record<string, CSSProperties> {
  return Object.fromEntries(board.promoted.map((sq) => [sq, PROMOTED]));
}

const highlight = (move: BughouseBoardView['lastMove']) => (move ? { from: move.from ?? move.to, to: move.to } : null);

/** Sends moves and drops for the viewer's board, showing them right away. */
function useMyMoves(board: BughouseBoardView, send: Send) {
  const [pending, setPending] = useState<Pending | null>(null);
  const shown = pending?.ply === board.moves.length ? pending : null;

  function submit(move: string, next: Omit<Pending, 'ply'> | null) {
    const ply = board.moves.length;
    if (next) setPending({ ply, ...next });
    void send({ type: 'move', board: board.id, move, ply }).then((ok) => {
      if (!ok) setPending((p) => (p?.ply === ply ? null : p));
    });
  }

  function onMove(move: MoveInput, legal: string[]): boolean {
    const uci = moveToUci(move);
    if (!legal.includes(uci)) return false;
    let fen: string | null = null;
    try {
      const chess = new Chess(board.fen);
      chess.move(move);
      fen = chess.fen();
    } catch {
      // chess.js can't follow every bughouse position; the server's answer will show it.
    }
    submit(uci, fen ? { fen, lastMove: { from: move.from, to: move.to }, drop: null } : null);
    return true;
  }

  function onDrop(role: DropRole, square: string) {
    const letter = board.turn === 'white' ? role.toUpperCase() : role;
    submit(`${role.toUpperCase()}@${square}`, {
      fen: fenAfterDrop(board.fen, letter, square),
      lastMove: { from: square, to: square },
      drop: role,
    });
  }

  return { shown, onMove, onDrop };
}

/** Plays a sound when someone drops a piece on the shown board (Board8 only knows normal moves). */
function useDropSounds(board: BughouseBoardView) {
  const last = board.moves.at(-1)?.uci;
  const seen = useRef({ id: board.id, last });
  useEffect(() => {
    const before = seen.current;
    if (before.id === board.id && before.last === last) return;
    seen.current = { id: board.id, last };
    // Swapping boards isn't a move.
    if (before.id === board.id && last?.includes('@')) playSound(board.check ? 'check' : 'move');
  }, [board.id, last, board.check]);
}

/** Toasts and briefly shows the partner's newest quick-chat line. */
function usePartnerHint(game: BughouseView, partnerSeat: string | null, partnerName: string) {
  const latest = game.hints.findLast((h) => h.seat === partnerSeat) ?? null;
  const seenId = useRef(latest?.id ?? 0);
  const [fresh, setFresh] = useState<typeof latest>(null);
  // Every snapshot rebuilds the hint objects, so only a new id counts as a new hint.
  useEffect(() => {
    if (!latest || latest.id <= seenId.current) return;
    seenId.current = latest.id;
    setFresh(latest);
    playSound('notify');
    toast(`${partnerName}: ${hintText(latest.hint)}`);
  }, [latest, partnerName]);
  const freshId = fresh?.id;
  useEffect(() => {
    if (freshId === undefined) return;
    const timer = setTimeout(() => setFresh(null), 6_000);
    return () => clearTimeout(timer);
  }, [freshId]);
  return fresh;
}

/** A player's name with their pocket beside it, above or below a board. */
function PocketRow({
  name,
  pocket,
  color,
  control,
  droppable,
  hint,
}: {
  name: string;
  pocket: BughouseBoardView['pockets']['white'];
  color: Side;
  control?: DropControl | null;
  droppable?: Record<DropRole, string[]>;
  hint?: ReactNode;
}) {
  return (
    <div className="flex h-11 min-w-0 items-center gap-3">
      <span className="arcade-label w-14 shrink-0 truncate text-sm">{name}</span>
      <Pocket pocket={pocket} color={color} control={control} droppable={droppable} />
      {hint}
    </div>
  );
}

/** A small notice across the top of a board. */
function BoardPill({ small, children }: { small?: boolean; children: ReactNode }) {
  return (
    <motion.span
      initial={{ y: -8, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      className={cn(
        'arcade-label pointer-events-none absolute top-2 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-full border-2 border-ink bg-warning whitespace-nowrap text-ink',
        small ? 'px-2 py-0.5 text-[10px] [&_svg]:size-3' : 'px-3 py-1 text-xs [&_svg]:size-4',
      )}
    >
      <HourglassIcon aria-hidden /> {children}
    </motion.span>
  );
}

/** The small board's notice: whether its game is paused (and if this is where time ran out), or waiting for a piece. */
function MiniPill({ board }: { board: BughouseBoardView }) {
  const pending = useSeatContext().session.flagPending;
  if (pending) {
    const here = board.seats.white === pending.flagged || board.seats.black === pending.flagged;
    return <BoardPill small>{here ? 'Out of time' : 'Paused'}</BoardPill>;
  }
  return board.waiting ? <BoardPill small>Waiting for a piece</BoardPill> : null;
}

/** The result on the board where the game ended (the other board stays as it was). */
function EndMarks({ board, orientation }: { board: BughouseBoardView; orientation: Side }) {
  const { session } = useSeatContext();
  const outcome = session.mode === 'bughouse' ? (session.game?.outcome ?? null) : null;
  return <BoardEndMarks fen={board.fen} orientation={orientation} outcome={bughouseBoardOutcome(outcome, board.id)} />;
}

/** The partner's board, small: tap it to swap which board is big. */
function MiniBoard({
  board,
  orientation,
  mine,
  onSwap,
  className,
  style,
}: {
  board: BughouseBoardView;
  orientation: Side;
  mine: boolean;
  onSwap: () => void;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div className={cn('relative', className)} style={style}>
      <Board8
        fen={board.fen}
        orientation={orientation}
        lastMove={highlight(board.lastMove)}
        squareStyles={promotedStyles(board)}
        sounds={false}
        reserve={0}
        className="w-full"
        overlay={<EndMarks board={board} orientation={orientation} />}
      />
      <MiniPill board={board} />
      <button
        type="button"
        aria-label={mine ? 'Show your board big' : "Show your partner's board big"}
        onClick={onSwap}
        className="absolute inset-0 z-10 flex items-end justify-end rounded-xl p-1 outline-none focus-visible:ring-4 focus-visible:ring-ring/60"
      >
        <span className="grid size-7 place-items-center rounded-full border-2 border-ink bg-card text-foreground [&_svg]:size-4">
          <ArrowLeftRightIcon aria-hidden />
        </span>
      </button>
    </div>
  );
}

/** Both boards, all four seats and pockets, drops, partner chat and resign. */
export function BughouseGame({ session, game, send, Seat, wide, frame }: GameViewProps<'bughouse'>) {
  const you = game.you;
  const myId: BughouseBoardId = you?.board ?? 'a';
  const partnerId: BughouseBoardId = myId === 'a' ? 'b' : 'a';
  const myColor: Side = you?.color ?? 'white';
  const [focus, setFocus] = useState<'mine' | 'partner'>('mine');
  const swap = () => setFocus((f) => (f === 'mine' ? 'partner' : 'mine'));
  const bigId = focus === 'mine' ? myId : partnerId;
  const smallId = bigId === myId ? partnerId : myId;
  // A flag pauses both boards: show the one where time ran out big, where the answer is given.
  const flaggedBoard = session.flagPending && (session.flagPending.flagged.startsWith('a') ? 'a' : 'b');
  useEffect(() => {
    if (flaggedBoard) setFocus(flaggedBoard === myId ? 'mine' : 'partner');
  }, [flaggedBoard, myId]);
  const orientationOf = (id: BughouseBoardId): Side => (id === myId ? myColor : other(myColor));

  const mine = game.boards[myId];
  const playing = you !== null && session.status === 'active';
  // A clock ran out on either board: everything waits for the answer.
  const paused = session.flagPending !== null;
  const myTurn = playing && mine.turn === myColor;
  const { shown, onMove, onDrop } = useMyMoves(mine, send);
  const playMove = (move: MoveInput) => onMove(move, game.legalMoves);
  // Board moves only: drops can't be premoved, and chess.js judges the premove on the plain board.
  const premove = usePremove({ fen: shown?.fen ?? mine.fen, myColor: you ? myColor : null, onMove: playMove, enabled: playing });
  const dropsLegal = myTurn && !shown && bigId === myId;
  const control = useDropControl(game.legalDrops, dropsLegal, onDrop);
  useDropSounds(game.boards[bigId]);

  const partnerSeat = you ? game.boards[partnerId].seats[other(myColor)] : null;
  const partnerName = session.seats.find((s) => s.id === partnerSeat)?.user?.name ?? 'Partner';
  const partnerHint = usePartnerHint(game, partnerSeat, partnerName);
  const [hintCooldown, setHintCooldown] = useState(false);

  function sendHint(hint: BughouseHint) {
    setHintCooldown(true);
    setTimeout(() => setHintCooldown(false), 1_000);
    void send({ type: 'hint', hint }).then((ok) => ok && toast.success('Sent to your partner'));
  }

  const big = game.boards[bigId];
  const bigOrientation = orientationOf(bigId);
  const bigShown = bigId === myId && shown ? shown : null;
  // Show the pending drop as already gone from the pocket.
  const bigPockets = bigShown?.drop
    ? { ...big.pockets, [myColor]: { ...big.pockets[myColor], [bigShown.drop]: big.pockets[myColor][bigShown.drop] - 1 } }
    : big.pockets;
  const hasPieces = Object.values(bigPockets[myColor]).some((n) => n > 0);
  const showDropTip = playing && bigId === myId && hasPieces;

  const small = game.boards[smallId];
  const smallOrientation = orientationOf(smallId);
  const nameOf = (board: BughouseBoardView, color: Side) => {
    const seat = session.seats.find((s) => s.id === board.seats[color]);
    if (seat && session.yourSeats.includes(seat.id)) return 'You';
    return seat?.user?.name ?? 'Open';
  };
  const seatLine = (board: BughouseBoardView, color: Side) => {
    const seat = session.seats.find((s) => s.id === board.seats[color]);
    return `${color === 'white' ? 'White' : 'Black'} · ${seat?.team === 'team1' ? 'team lime' : 'team pink'}`;
  };

  const bubble = (
    <AnimatePresence>
      {partnerHint && (
        <motion.div
          key={partnerHint.id}
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.6, opacity: 0 }}
          className={cn(
            'arcade-label flex items-center gap-2 rounded-[12px] border-3 border-ink bg-primary py-1 pr-3 pl-1.5 text-sm text-ink shadow-[0_4px_0_var(--ink)]',
            !wide && 'pointer-events-none absolute top-2 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap',
          )}
        >
          <span className="grid size-7 place-items-center rounded-lg bg-white/60">
            <HintArt hint={partnerHint.hint} color={other(myColor)} />
          </span>
          {partnerName}: {hintText(partnerHint.hint)}
        </motion.div>
      )}
    </AnimatePresence>
  );

  const chat = playing && (
    <div className="flex min-w-0 flex-1 items-center gap-1.5">
      <HintChips color={myColor} disabled={hintCooldown || paused} onSend={sendHint} />
      <InfoHint title="Partner chat" label="What do these buttons do?">
        Quick messages your partner sees right away. Tap a piece to ask them to capture one for you.
      </InfoHint>
    </div>
  );
  const resign = playing && (
    <Tip label={paused ? PAUSED_LABEL : 'Give up for your team'}>
      <ConfirmButton
        variant="secondary"
        size={wide ? 'md' : 'icon'}
        className={wide ? RESIGN_BUTTON : 'text-warning'}
        disabled={paused}
        aria-label="Resign"
        title="Resign for your team?"
        description="Both of you lose this match."
        illustration="raisedHand"
        confirmLabel="Resign"
        onConfirm={() => void send({ type: 'resign' })}
      >
        <FlagIcon /> {wide && 'Resign'}
      </ConfirmButton>
    </Tip>
  );
  const pocketHint = bigId === myId && playing && (
    <InfoHint title="Your pocket" label="What's the pocket?">
      Pieces your partner captured for you. On your turn, tap one and then an empty square to drop it instead of moving. Pawns can't go on
      the first or last row.
    </InfoHint>
  );

  const board = (
    <div className="relative size-full">
      <Board8
        fen={bigShown?.fen ?? big.fen}
        orientation={bigOrientation}
        movable={bigId === myId && !bigShown && !control.selected && game.legalMoves.length > 0 ? myColor : null}
        onMove={playMove}
        premove={bigId === myId ? premove : undefined}
        lastMove={bigShown?.lastMove ?? highlight(big.lastMove)}
        squareStyles={promotedStyles(big)}
        reserve={0}
        className="w-full"
        overlay={
          <>
            {bigId === myId && (
              <DropLayer control={control} squares={control.selected ? game.legalDrops[control.selected] : []} orientation={myColor} />
            )}
            <FlagOverlay />
            <EndMarks board={big} orientation={bigOrientation} />
          </>
        }
      />
      {big.waiting && !session.flagPending && <BoardPill>Waiting for a piece</BoardPill>}
      {!wide && bubble}
      <DragGhost drag={control.drag} color={myColor} />
    </div>
  );
  const topPocket = (
    <PocketRow name={nameOf(big, other(bigOrientation))} pocket={bigPockets[other(bigOrientation)]} color={other(bigOrientation)} />
  );
  const bottomPocket = (
    <PocketRow
      name={nameOf(big, bigOrientation)}
      pocket={bigPockets[bigOrientation]}
      color={bigOrientation}
      control={bigId === myId && playing ? control : null}
      droppable={dropsLegal ? game.legalDrops : undefined}
      hint={pocketHint}
    />
  );
  const dropTip = showDropTip && (
    <TipBanner id="bughouse-drops">New piece! Tap it in your pocket, then an empty square to drop it.</TipBanner>
  );

  if (wide) {
    return frame({
      board,
      top: topPocket,
      bottom: (
        <div className="flex flex-col gap-2">
          {bottomPocket}
          {dropTip}
        </div>
      ),
      left: (
        <PartnerPanel board={small} orientation={smallOrientation} mine={smallId === myId} onSwap={swap} Seat={Seat} line={seatLine}>
          {bubble}
        </PartnerPanel>
      ),
      side: (
        <div className="flex flex-1 flex-col justify-center gap-4">
          <Seat seatId={big.seats[other(bigOrientation)]} size="lg" subtitle={seatLine(big, other(bigOrientation))} />
          <Seat seatId={big.seats[bigOrientation]} size="lg" subtitle={seatLine(big, bigOrientation)} />
          {chat && (
            <Panel className="flex flex-col gap-2.5 p-3.5">
              <span className="arcade-label text-sm text-accent">Team chat</span>
              {chat}
            </Panel>
          )}
        </div>
      ),
      controls: resign,
    });
  }

  return frame({
    board,
    top: (
      <div className="flex flex-col gap-2">
        {dropTip}
        <div className="flex items-stretch gap-2">
          <div className="flex min-w-0 flex-1 flex-col justify-between gap-1.5">
            <Seat seatId={big.seats[other(bigOrientation)]} subtitle={seatLine(big, other(bigOrientation))} />
            {topPocket}
          </div>
          <div className="flex w-20 shrink-0 flex-col items-center gap-1">
            <MiniBoard board={small} orientation={smallOrientation} mine={smallId === myId} onSwap={swap} className="w-full" />
            <span className="arcade-label text-[10px] text-muted-foreground">{smallId === myId ? 'Your board' : 'Partner'}</span>
          </div>
        </div>
      </div>
    ),
    bottom: (
      <div className="flex flex-col gap-1.5">
        <Seat seatId={big.seats[bigOrientation]} subtitle={seatLine(big, bigOrientation)} />
        {bottomPocket}
      </div>
    ),
    controls: playing && (
      <div className="flex w-full items-center justify-between gap-2">
        {chat}
        {resign}
      </div>
    ),
  });
}

/** Wide screens, left: the partner's board with its two players. */
function PartnerPanel({
  board,
  orientation,
  mine,
  onSwap,
  Seat,
  line,
  children,
}: {
  board: BughouseBoardView;
  orientation: Side;
  mine: boolean;
  onSwap: () => void;
  Seat: ComponentType<SeatProps>;
  line: (board: BughouseBoardView, color: Side) => string;
  children: ReactNode;
}) {
  // The board takes whatever height the column has left, and the pockets give way on short screens
  // (1260x555 with a tip open), so both seats always fit. The panel's own height comes from the column,
  // not its content, so hiding the pockets can't flip it back.
  const [panelRef, panel] = useElementSize<HTMLDivElement>();
  const [slotRef, slot] = useElementSize<HTMLDivElement>();
  const roomy = panel.height >= 300;
  const size = Math.floor(Math.min(slot.width, slot.height));
  return (
    <div ref={panelRef} className="flex min-h-0 flex-1 flex-col gap-2">
      <span className="arcade-label text-sm text-accent">{mine ? 'Your board' : 'Partner board'}</span>
      <Seat seatId={board.seats[other(orientation)]} size="sm" subtitle={line(board, other(orientation))} />
      {roomy && <Pocket pocket={board.pockets[other(orientation)]} color={other(orientation)} size="sm" />}
      <div ref={slotRef} className="flex min-h-0 flex-1 justify-center">
        {size >= 48 && (
          <MiniBoard board={board} orientation={orientation} mine={mine} onSwap={onSwap} className="shrink-0" style={{ width: size }} />
        )}
      </div>
      {roomy && <Pocket pocket={board.pockets[orientation]} color={orientation} size="sm" />}
      <Seat seatId={board.seats[orientation]} size="sm" subtitle={line(board, orientation)} />
      {children}
    </div>
  );
}

/** PiP: the viewer's board with its two seats and pockets. */
export function BughouseCompact({ game, Seat }: CompactViewProps<'bughouse'>) {
  const id = game.you?.board ?? 'a';
  const board = game.boards[id];
  const bottom: Side = game.you?.color ?? 'white';
  const top = other(bottom);
  return (
    <div className="flex h-full items-center gap-2 p-1">
      <div className="relative h-full shrink-0 [--board-reserve:12px]">
        <Board8
          fen={board.fen}
          orientation={bottom}
          lastMove={highlight(board.lastMove)}
          overlay={
            <>
              <FlagOverlay compact />
              <EndMarks board={board} orientation={bottom} />
            </>
          }
          reserve={12}
          className="max-h-full w-auto rounded-xl p-0.5"
        />
        {board.waiting && <BoardPill small>Waiting for a piece</BoardPill>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-1 self-stretch py-1">
        <Seat seatId={board.seats[top]} size="sm" />
        <Pocket pocket={board.pockets[top]} color={top} size="sm" />
        <CompactResult />
        <Pocket pocket={board.pockets[bottom]} color={bottom} size="sm" />
        <Seat seatId={board.seats[bottom]} size="sm" />
      </div>
    </div>
  );
}
