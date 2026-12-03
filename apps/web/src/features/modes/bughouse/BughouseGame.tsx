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
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { TipBanner, useTipVisible } from '@/ui/kit/HelpSheet';
import { InfoHint } from '@/ui/kit/InfoHint';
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

/** Height of a seat row (seat card and pocket) above or below a board, gap included. */
const ROW_PX = 50;
/** Partner strip under the main board on narrow screens, gap included. */
const STRIP_PX = 148;
const CONTROLS_PX = 40;
/** The first-time drop tip under the board on phones (two lines of text), gap included. */
const DROP_TIP_PX = 68;
/** Wide layout, partner column: its label, two small seat rows, the chat row and the gaps between them. */
const SIDE_CHROME_PX = 206;

const PROMOTED: CSSProperties = { boxShadow: 'inset 0 0 0 3px rgb(255 210 63 / 0.75)' };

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

interface SeatRowProps {
  board: BughouseBoardView;
  color: Side;
  Seat: ComponentType<SeatProps>;
  pocket: BughouseBoardView['pockets']['white'];
  size?: 'sm' | 'md';
  control?: DropControl | null;
  droppable?: Record<DropRole, string[]>;
  /** Extra at the end of the row, e.g. an explanation. */
  hint?: ReactNode;
}

/** A seat card with that player's pocket beside it. */
function SeatRow({ board, color, Seat, pocket, size = 'md', control, droppable, hint }: SeatRowProps) {
  return (
    <div className="flex h-[42px] items-center gap-2">
      <Seat seatId={board.seats[color]} size="sm" className="min-w-0 flex-1" />
      <Pocket pocket={pocket} color={color} size={size} control={control} droppable={droppable} />
      {hint}
    </div>
  );
}

function WaitingPill({ small }: { small?: boolean }) {
  return (
    <motion.span
      initial={{ y: -8, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      className={cn(
        'pointer-events-none absolute top-2 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-full bg-warning font-display font-semibold whitespace-nowrap text-warning-foreground shadow-pop',
        small ? 'px-2 py-0.5 text-xs [&_svg]:size-3' : 'px-3 py-1 text-sm [&_svg]:size-4',
      )}
    >
      <HourglassIcon aria-hidden /> Waiting for a piece
    </motion.span>
  );
}

/** Both boards, all four seats and pockets, drops, partner chat and resign. */
export function BughouseGame({ session, game, send, Seat, reserve }: GameViewProps<'bughouse'>) {
  const wide = useMediaQuery('(min-width: 768px)');
  const you = game.you;
  const myId: BughouseBoardId = you?.board ?? 'a';
  const partnerId: BughouseBoardId = myId === 'a' ? 'b' : 'a';
  const myColor: Side = you?.color ?? 'white';
  const [focus, setFocus] = useState<'mine' | 'partner'>('mine');
  const bigId = focus === 'mine' ? myId : partnerId;
  const smallId = bigId === myId ? partnerId : myId;
  const orientationOf = (id: BughouseBoardId): Side => (id === myId ? myColor : other(myColor));

  const mine = game.boards[myId];
  const playing = you !== null && session.status === 'active';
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
  // Phones shrink the board while the drop tip shows, instead of pushing the chat row under the tab bar.
  const dropTipVisible = useTipVisible('bughouse-drops');
  const dropTipOpen = showDropTip && dropTipVisible;
  // The drop tip sits above both boards, so it shrinks them while it shows.
  const tipPx = dropTipOpen ? DROP_TIP_PX : 0;
  const boardReserve = reserve + 2 * ROW_PX + tipPx + (wide ? 0 : STRIP_PX + (playing ? CONTROLS_PX : 0));

  // Wide: the partner board takes the height its column's rows leave over (at most the column's width).
  const miniWidth = `clamp(6rem, calc(100dvh - ${reserve + SIDE_CHROME_PX + tipPx}px), 100%)`;

  const controls = playing && (
    <div className="flex items-center justify-center gap-1">
      <HintChips color={myColor} disabled={hintCooldown} onSend={sendHint} />
      <ConfirmButton
        size="icon-sm"
        variant="secondary"
        aria-label="Resign"
        title="Resign for your team?"
        description="Both of you lose this match."
        illustration="raisedHand"
        confirmLabel="Resign"
        onConfirm={() => void send({ type: 'resign' })}
      >
        <FlagIcon />
      </ConfirmButton>
      <InfoHint title="Partner chat" label="What do these buttons do?">
        Quick messages your partner sees right away. Tap a piece to ask them to capture one for you. The flag resigns for both of you.
      </InfoHint>
    </div>
  );

  const small = game.boards[smallId];
  const smallOrientation = orientationOf(smallId);
  const miniBoard = (
    <div className={cn('relative', wide ? 'mx-auto' : 'w-[136px] shrink-0')} style={wide ? { width: miniWidth } : undefined}>
      <Board8
        fen={small.fen}
        orientation={smallOrientation}
        lastMove={highlight(small.lastMove)}
        squareStyles={promotedStyles(small)}
        sounds={false}
        reserve={0}
        className="w-full rounded-xl p-1"
      />
      {small.waiting && <WaitingPill small />}
      <button
        type="button"
        aria-label={smallId === myId ? 'Show your board big' : "Show your partner's board big"}
        onClick={() => setFocus((f) => (f === 'mine' ? 'partner' : 'mine'))}
        className="absolute inset-0 z-10 flex items-end justify-end rounded-xl p-1 outline-none focus-visible:ring-4 focus-visible:ring-ring/60"
      >
        <span className="grid size-7 place-items-center rounded-full bg-background/80 text-foreground shadow-soft [&_svg]:size-4">
          <ArrowLeftRightIcon aria-hidden />
        </span>
      </button>
    </div>
  );
  const smallPanel = wide ? (
    <div className="flex flex-col gap-2">
      <SeatRow board={small} color={other(smallOrientation)} Seat={Seat} pocket={small.pockets[other(smallOrientation)]} size="sm" />
      {miniBoard}
      <SeatRow board={small} color={smallOrientation} Seat={Seat} pocket={small.pockets[smallOrientation]} size="sm" />
    </div>
  ) : (
    <div className="flex items-stretch gap-2">
      {miniBoard}
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-1">
        <Seat seatId={small.seats[other(smallOrientation)]} size="sm" />
        <Pocket pocket={small.pockets[other(smallOrientation)]} color={other(smallOrientation)} size="sm" />
        <Pocket pocket={small.pockets[smallOrientation]} color={smallOrientation} size="sm" />
        <Seat seatId={small.seats[smallOrientation]} size="sm" />
      </div>
    </div>
  );

  const bubble = (
    <AnimatePresence>
      {partnerHint && (
        <motion.div
          key={partnerHint.id}
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.6, opacity: 0 }}
          className="flex items-center gap-2 self-start rounded-2xl rounded-tl-sm bg-candy-pink py-1 pr-3 pl-1.5 font-display text-sm font-semibold text-zinc-900 shadow-pop"
        >
          <span className="grid size-7 place-items-center rounded-xl bg-white/60">
            <HintArt hint={partnerHint.hint} color={other(myColor)} />
          </span>
          {partnerName}: {hintText(partnerHint.hint)}
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <div className="flex w-full flex-col gap-2">
      {showDropTip && <TipBanner id="bughouse-drops">New piece! Tap it in your pocket, then an empty square to drop it.</TipBanner>}
      <div className={cn('flex w-full', wide ? 'flex-row items-start justify-center gap-4' : 'flex-col gap-2')}>
        <div className="min-w-0 flex-1">
          {/* Wide: the seat rows line up with the board. Narrow: they take the full width so names fit. */}
          <div
            style={{ '--board-reserve': `${boardReserve}px` } as CSSProperties}
            className={cn('flex flex-col gap-2', wide ? 'board-fit mx-auto' : 'w-full')}
          >
            <SeatRow board={big} color={other(bigOrientation)} Seat={Seat} pocket={bigPockets[other(bigOrientation)]} />
            <div className={cn('relative aspect-square', wide ? 'w-full' : 'board-fit mx-auto')}>
              <Board8
                fen={bigShown?.fen ?? big.fen}
                orientation={bigOrientation}
                movable={bigId === myId && !bigShown && !control.selected && game.legalMoves.length > 0 ? myColor : null}
                onMove={playMove}
                premove={bigId === myId ? premove : undefined}
                lastMove={bigShown?.lastMove ?? highlight(big.lastMove)}
                squareStyles={promotedStyles(big)}
                reserve={boardReserve}
                overlay={
                  bigId === myId && (
                    <DropLayer
                      control={control}
                      squares={control.selected ? game.legalDrops[control.selected] : []}
                      orientation={myColor}
                    />
                  )
                }
              />
              {big.waiting && <WaitingPill />}
            </div>
            <SeatRow
              board={big}
              color={bigOrientation}
              Seat={Seat}
              pocket={bigPockets[bigOrientation]}
              control={bigId === myId && playing ? control : null}
              droppable={dropsLegal ? game.legalDrops : undefined}
              hint={
                bigId === myId &&
                playing && (
                  <InfoHint title="Your pocket" label="What's the pocket?">
                    Pieces your partner captured for you. On your turn, tap one and then an empty square to drop it instead of moving. Pawns
                    can't go on the first or last row.
                  </InfoHint>
                )
              }
            />
          </div>
        </div>
        <div className={cn('flex flex-col gap-2', wide ? 'w-80 shrink-0' : 'w-full')}>
          {wide && (
            <span className="font-display text-sm font-semibold text-muted-foreground">
              {smallId === myId ? 'Your board' : 'Partner board'}
            </span>
          )}
          {smallPanel}
          {bubble}
          {controls}
        </div>
        <DragGhost drag={control.drag} color={myColor} />
      </div>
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
          reserve={12}
          className="max-h-full w-auto rounded-xl p-0.5"
        />
        {board.waiting && <WaitingPill small />}
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-1 self-stretch py-1">
        <Seat seatId={board.seats[top]} size="sm" />
        <Pocket pocket={board.pockets[top]} color={top} size="sm" />
        <Pocket pocket={board.pockets[bottom]} color={bottom} size="sm" />
        <Seat seatId={board.seats[bottom]} size="sm" />
      </div>
    </div>
  );
}
