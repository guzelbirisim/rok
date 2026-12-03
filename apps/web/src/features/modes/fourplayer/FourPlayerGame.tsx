import {
  FOUR_ARMIES,
  type FourArmy,
  type FourEvent,
  type FourOutReason,
  type FourPiece,
  type FourPlayerView,
  type FourScoreReason,
} from '@rok/shared';
import { FlagIcon, TrophyIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type CSSProperties, Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { FourPlayerBoard, NO_MOVES } from '@/boards/FourPlayerBoard';
import { ARMY_COLORS, ARMY_LABELS, CORNER_OF_SIDE, type Corner, parseUci, type Side, sidesFor } from '@/boards/fourPlayerGeometry';
import { playSound } from '@/lib/sound';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { InfoHint, TipBanner } from '@/ui/kit';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { useTipVisible } from '@/ui/kit/HelpSheet';
import type { CompactViewProps, GameViewProps } from '../types';
import { ArmyBadge } from './ArmyBadge';

/** Seat rows above and below the board plus the controls row, when stacked (narrow screens). */
const STACKED_PX = 2 * 44 + 3 * 8 + 44;
/** Just the controls row under the board, when seats sit beside it (lg and up). */
const SIDE_PX = 44 + 8;
/** The first-game tip above the seats on narrow screens (three lines on a phone) plus its gap. */
const SEAT_TIP_PX = 84 + 8;

const AREA: Record<Corner, string> = {
  'top-left': '[grid-area:tl]',
  'top-right': '[grid-area:tr]',
  'bottom-left': '[grid-area:bl] lg:self-end',
  'bottom-right': '[grid-area:br] lg:self-end',
};

interface PendingMove {
  ply: number;
  from: string;
  to: string;
  promotion: string | null;
}

/** Shows our move at once; the server's next view confirms it or puts the piece back. */
function useOptimisticMove(game: FourPlayerView, send: GameViewProps<'fourplayer'>['send']) {
  const [pending, setPending] = useState<PendingMove | null>(null);
  const shown = pending?.ply === game.ply ? pending : null;

  const pieces = useMemo((): FourPiece[] => {
    if (!shown) return game.pieces;
    const moving = game.pieces.find((p) => p.square === shown.from);
    if (!moving) return game.pieces;
    const type = (shown.promotion ?? moving.type) as FourPiece['type'];
    return [...game.pieces.filter((p) => p.square !== shown.from && p.square !== shown.to), { ...moving, square: shown.to, type }];
  }, [game.pieces, shown]);

  function onMove(uci: string) {
    const parsed = parseUci(uci);
    if (!parsed || !game.legalMoves.includes(uci)) return;
    const ply = game.ply;
    setPending({ ply, ...parsed });
    void send({ type: 'move', uci, ply }).then((ok) => {
      if (!ok) setPending((p) => (p?.ply === ply ? null : p));
    });
  }

  return { pieces, lastMove: shown ? { from: shown.from, to: shown.to } : game.lastMove, onMove, pending: !!shown };
}

/** Move, capture and check sounds as the game moves on (any army's move). */
function useMoveSounds(game: FourPlayerView) {
  const previous = useRef({ ply: game.ply, count: game.pieces.length });
  useEffect(() => {
    const before = previous.current;
    previous.current = { ply: game.ply, count: game.pieces.length };
    if (game.ply <= before.ply) return;
    const check = FOUR_ARMIES.some((a) => game.players[a].inCheck && game.players[a].status !== 'out');
    playSound(check ? 'check' : game.pieces.length < before.count ? 'capture' : 'move');
  }, [game.ply, game.pieces.length, game.players]);
}

function leaderOf(game: FourPlayerView): FourArmy | null {
  if (game.variant !== 'ffa') return null;
  const best = Math.max(...FOUR_ARMIES.map((a) => game.players[a].points));
  const top = FOUR_ARMIES.filter((a) => game.players[a].points === best);
  return best > 0 && top.length === 1 ? top[0]! : null;
}

function cornerBadges(game: FourPlayerView) {
  const leader = leaderOf(game);
  return Object.fromEntries(
    FOUR_ARMIES.map((army) => [
      army,
      <ArmyBadge
        key={army}
        army={army}
        player={game.players[army]}
        variant={game.variant}
        isTurn={game.turn === army}
        leading={leader === army}
      />,
    ]),
  );
}

const SCORE_TEXT: Record<FourScoreReason, string> = {
  capture: 'capture',
  checkmate: 'checkmate!',
  stalemate: 'stalemate',
  'double-check': 'double check!',
  'triple-check': 'triple check!',
  draw: 'draw',
  'last-standing': 'last one standing',
};
const OUT_TEXT: Record<FourOutReason, string> = {
  checkmated: 'is checkmated',
  stalemated: 'is stalemated',
  'king-captured': 'lost their king',
  resigned: 'resigned',
  timeout: 'ran out of time',
  abandoned: 'left',
  claimed: 'claimed the win',
  empty: 'sits out',
};

function eventText(event: FourEvent): string {
  return event.kind === 'score' ? `+${event.points} ${SCORE_TEXT[event.reason]}` : OUT_TEXT[event.reason];
}

/** The latest thing that happened this round: "Blue +20 checkmate!". */
function EventTicker({ game }: { game: FourPlayerView }) {
  const event = game.events.findLast((e) => e.reason !== 'empty' && e.ply >= game.ply - 3);
  return (
    <div className="flex min-w-0 flex-1 items-center" aria-live="polite">
      <AnimatePresence mode="popLayout">
        {event && (
          <motion.span
            key={`${event.ply}-${event.kind}-${event.army}-${event.reason}`}
            initial={{ scale: 0.6, opacity: 0, y: 8 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 20 }}
            style={{ '--army': ARMY_COLORS[event.army] } as CSSProperties}
            className="flex min-w-0 items-center gap-1.5 rounded-full bg-[color-mix(in_oklab,var(--army)_24%,var(--card))] py-1 pr-3 pl-1.5"
          >
            <span className="size-4 shrink-0 rounded-full bg-(--army)" aria-hidden />
            <span className="truncate font-display text-sm font-semibold">
              {ARMY_LABELS[event.army]} {eventText(event)}
            </span>
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}

const POINT_ROWS: [string, string][] = [
  ['Pawn', '1'],
  ['Knight', '3'],
  ['Bishop or rook', '5'],
  ['Queen', '9'],
  ['Promoted queen', '1'],
  ['Checkmate a player', '20'],
  ['Check two kings at once', '5'],
  ['Stuck on your turn, not in check', '20'],
];

/** "?" next to the scores: what each thing is worth in Free for all. */
function PointsHint() {
  return (
    <InfoHint title="How points work" label="How points work">
      <p>Points go to whoever makes the capture or the checkmate. Most points at the end wins.</p>
      <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 text-sm">
        {POINT_ROWS.map(([what, points]) => (
          <Fragment key={what}>
            <dt>{what}</dt>
            <dd className="text-right font-display font-semibold tabular-nums">+{points}</dd>
          </Fragment>
        ))}
      </dl>
      <p className="mt-2">Grey pieces are worth 0. Checking with a queen gives less for double checks.</p>
    </InfoHint>
  );
}

/** First game only: where you are and whose turn comes next. */
function SeatTip({ you, variant }: { you: FourArmy; variant: FourPlayerView['variant'] }) {
  const partner = FOUR_ARMIES[(FOUR_ARMIES.indexOf(you) + 2) % 4]!;
  return (
    <TipBanner id="fourplayer-first-game" illustration="fourLeafClover" className="bg-[color-mix(in_oklab,var(--accent)_15%,var(--card))]">
      You're {ARMY_LABELS[you]} at the bottom. Turns go clockwise: Red, Blue, Yellow, Green.
      {variant === 'teams' && ` ${ARMY_LABELS[partner]}, across from you, is your partner.`}
    </TipBanner>
  );
}

/** The cross-shaped board with a corner badge per army, seat cards around it, resign and claim. */
export function FourPlayerGame({ session, game, send, Seat, reserve }: GameViewProps<'fourplayer'>) {
  const bottom = game.you ?? 'red';
  const sides = sidesFor(bottom);
  const { pieces, lastMove, onMove, pending } = useOptimisticMove(game, send);
  useMoveSounds(game);
  const playing = game.you !== null && session.status === 'active' && game.players[game.you].status === 'active';
  const checked = FOUR_ARMIES.filter((a) => game.players[a].inCheck);
  // Narrow screens: the tip sits above the seats and the board shrinks while it shows.
  const tipOpen = useTipVisible('fourplayer-first-game') && playing;
  const stacked = reserve + STACKED_PX + (tipOpen ? SEAT_TIP_PX : 0);

  return (
    <div
      style={{ '--stacked': `${stacked}px`, '--side': `${reserve + SIDE_PX}px` } as CSSProperties}
      className={cn(
        "grid w-full grid-cols-2 gap-2 lg:grid-cols-[13rem_minmax(0,1fr)_13rem] lg:grid-rows-[auto_1fr_auto_auto] lg:[grid-template-areas:'tl_board_tr'_'tip_board_.'_'bl_board_br'_'._ctl_.']",
        tipOpen
          ? "[grid-template-areas:'tip_tip'_'tl_tr'_'board_board'_'bl_br'_'ctl_ctl']"
          : "[grid-template-areas:'tl_tr'_'board_board'_'bl_br'_'ctl_ctl']",
      )}
    >
      {tipOpen && game.you && (
        // Narrow: a row above the seats (the board's reserve makes room for it). Wide: fills the side column.
        <div className="[grid-area:tip] lg:self-center">
          <SeatTip you={game.you} variant={game.variant} />
        </div>
      )}
      {(Object.keys(sides) as Side[]).map((side) => (
        <Seat key={side} seatId={sides[side]} size="sm" className={AREA[CORNER_OF_SIDE[side]]} />
      ))}
      <div className="min-w-0 [--board-reserve:var(--stacked)] [grid-area:board] lg:[--board-reserve:var(--side)]">
        <FourPlayerBoard
          pieces={pieces}
          bottom={bottom}
          legalMoves={pending ? NO_MOVES : game.legalMoves}
          onMove={playing ? onMove : undefined}
          lastMove={lastMove}
          checked={checked}
          corners={cornerBadges(game)}
        />
      </div>
      <div className="flex h-11 min-w-0 items-center gap-2 [grid-area:ctl]">
        {game.variant === 'ffa' && (
          <span className="flex shrink-0 items-center gap-1 font-display text-sm font-semibold text-muted-foreground">
            Points
            <PointsHint />
          </span>
        )}
        <EventTicker game={game} />
        {playing && game.canClaim && (
          <Button size="sm" onClick={() => void send({ type: 'claim' })}>
            <TrophyIcon /> Claim win
          </Button>
        )}
        {playing && (
          <ConfirmButton
            size="sm"
            variant="secondary"
            title="Resign?"
            description={
              game.variant === 'teams'
                ? 'Your team loses this one.'
                : 'Your army turns grey and your king wanders off on its own. Your points still count.'
            }
            illustration="raisedHand"
            confirmLabel="Resign"
            onConfirm={() => void send({ type: 'resign' })}
          >
            <FlagIcon /> Resign
          </ConfirmButton>
        )}
      </div>
    </div>
  );
}

/** PiP: the board beside the four players in turn order. */
export function FourPlayerCompact({ game, Seat }: CompactViewProps<'fourplayer'>) {
  const bottom = game.you ?? 'red';
  return (
    <div className="flex h-full items-center gap-2 p-1">
      <div className="w-[calc(100dvh-12px)] shrink-0">
        <FourPlayerBoard
          pieces={game.pieces}
          bottom={bottom}
          lastMove={game.lastMove}
          checked={FOUR_ARMIES.filter((a) => game.players[a].inCheck)}
          reserve={12}
          className="rounded-xl p-0.5"
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 self-stretch">
        {FOUR_ARMIES.map((army) => (
          <div key={army} className="flex min-w-0 items-center gap-1.5">
            <span
              className="grid h-6 min-w-7 place-items-center rounded-lg px-1 font-display text-sm font-bold text-zinc-900 tabular-nums"
              style={{ backgroundColor: ARMY_COLORS[army], opacity: game.players[army].status === 'active' ? 1 : 0.45 }}
            >
              {game.variant === 'ffa' ? game.players[army].points : ''}
            </span>
            <Seat seatId={army} size="sm" className="min-w-0 flex-1" />
          </div>
        ))}
      </div>
    </div>
  );
}
