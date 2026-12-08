import type { MessageDescriptor } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { FOUR_ARMIES, type FourArmy, type FourEvent, type FourPiece, type FourPlayerView } from '@rok/shared';
import { FlagIcon, TrophyIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type CSSProperties, Fragment, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { FourPlayerBoard, NO_MOVES } from '@/boards/FourPlayerBoard';
import { ARMY_COLORS, parseUci, type Side, sidesFor } from '@/boards/fourPlayerGeometry';
import { playSound } from '@/lib/sound';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Clock } from '@/ui/kit/Clock';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import type { TurnCue } from '@/ui/kit/TurnCue';
import type { BoardTurns } from '../../reactions/placement';
import { CenterEndBadge } from '../../session/FinalMarks';
import { CompactResult } from '../../session/ResultPanel';
import { LOW_MS, useSeatClock, useSeatContext } from '../../session/Seat';
import { ACTION_BUTTON, ActionRow, RESIGN_BUTTON } from '../shared/GameActions';
import type { CompactViewProps, GameViewProps } from '../types';
import { ArmyBadge } from './ArmyBadge';
import { FourEndBanner } from './FourEndBanner';
import { endMarksOf, FALL_OF } from './fourEnd';
import { fourMoveSound, fourSoundState } from './moveSound';
import { ARMY_NAMES } from './names';
import { useFourPremove } from './useFourPremove';

/** Clockwise from the bottom, the order turns come round from the viewer's seat. */
const CLOCKWISE: readonly Side[] = ['bottom', 'left', 'top', 'right'];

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

/** Move and check sounds as the game moves on (any army's move); the board plays each capture's own sound. */
function useMoveSounds(game: FourPlayerView) {
  const previous = useRef(fourSoundState(game));
  useEffect(() => {
    const before = previous.current;
    previous.current = fourSoundState(game);
    const sound = fourMoveSound(before, previous.current);
    if (sound) playSound(sound);
  }, [game]);
}

/**
 * Our moves and the queued premove. Both views run it, so a premove queued in the full view stays
 * through PiP and still plays there when our turn comes.
 */
function useFourPlay(session: GameViewProps<'fourplayer'>['session'], game: FourPlayerView, send: GameViewProps<'fourplayer'>['send']) {
  const { pieces, lastMove, onMove, pending } = useOptimisticMove(game, send);
  const playing = game.you !== null && session.status === 'active' && game.players[game.you].status === 'active';
  const premove = useFourPremove(session.id, game, onMove, playing && !pending);
  return { pieces, lastMove, onMove, pending, playing, premove };
}

function leaderOf(game: Pick<FourPlayerView, 'variant' | 'players'>): FourArmy | null {
  if (game.variant !== 'ffa') return null;
  const best = Math.max(...FOUR_ARMIES.map((a) => game.players[a].points));
  const top = FOUR_ARMIES.filter((a) => game.players[a].points === best);
  return best > 0 && top.length === 1 ? top[0]! : null;
}

/** Who plays an army in a live game, for its corner tile. */
interface CornerPlayer {
  name: string;
  you: boolean;
  /** The viewer's turn cue, on their own corner. */
  cue?: TurnCue | null;
  clock?: ReactNode;
}

/** Each army's corner tile (with who plays it in a live game); in Teams the army whose fall ended the game is marked there too. */
export function cornerBadges(
  game: Pick<FourPlayerView, 'variant' | 'players' | 'turn' | 'outcome'>,
  players?: Partial<Record<FourArmy, CornerPlayer>>,
) {
  const leader = leaderOf(game);
  const fallen = game.variant === 'teams' && game.outcome?.loser ? game.outcome.loser : null;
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
        fallen={fallen === army && game.outcome ? FALL_OF[game.outcome.reason] : undefined}
        {...players?.[army]}
      />,
    ]),
  );
}

/** "Blue +20 checkmate!": what one event in the ticker says. Whole sentences, so each language orders them its own way. */
export function eventText(event: FourEvent, army: string): MessageDescriptor {
  if (event.kind === 'score') {
    const points = event.points;
    switch (event.reason) {
      case 'capture':
        return msg`${army} +${points} capture`;
      case 'checkmate':
        return msg`${army} +${points} checkmate!`;
      case 'stalemate':
        return msg`${army} +${points} stalemate`;
      case 'double-check':
        return msg`${army} +${points} double check!`;
      case 'triple-check':
        return msg`${army} +${points} triple check!`;
      case 'draw':
        return msg`${army} +${points} draw`;
      case 'last-standing':
        return msg`${army} +${points} last one standing`;
    }
  }
  switch (event.reason) {
    case 'checkmated':
      return msg`${army} is checkmated`;
    case 'stalemated':
      return msg`${army} is stalemated`;
    case 'king-captured':
      return msg`${army} lost their king`;
    case 'resigned':
      return msg`${army} resigned`;
    case 'timeout':
      return msg`${army} ran out of time`;
    case 'abandoned':
      return msg`${army} left`;
    case 'claimed':
      return msg`${army} claimed the win`;
    case 'empty':
      return msg`${army} sits out`;
  }
}

/** The latest thing that happened this round: "Blue +20 checkmate!". */
function EventTicker({ game }: { game: FourPlayerView }) {
  const { t } = useLingui();
  const event = game.events.findLast((e) => e.reason !== 'empty' && e.ply >= game.ply - 3);
  return (
    // Wide enough to read: on a narrow row it goes under "You're Blue" and Points instead of shrinking away.
    <div className="flex min-w-32 flex-1 items-center" aria-live="polite">
      <AnimatePresence mode="popLayout">
        {event && (
          <motion.span
            key={`${event.ply}-${event.kind}-${event.army}-${event.reason}`}
            initial={{ scale: 0.6, opacity: 0, y: 8 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            // The spring bounces it up into place, but its size eases out: growing past 1 would make the side column scroll.
            transition={{ type: 'spring', stiffness: 420, damping: 20, scale: { duration: 0.2, ease: 'easeOut' } }}
            style={{ '--army': ARMY_COLORS[event.army] } as CSSProperties}
            className="flex min-w-0 items-center gap-1.5 rounded-full bg-[color-mix(in_oklab,var(--army)_24%,var(--card))] py-1 pr-3 pl-1.5"
          >
            <span className="size-4 shrink-0 rounded-full bg-(--army)" aria-hidden />
            <span className="line-clamp-2 font-display text-sm leading-tight font-semibold">
              {t(eventText(event, t(ARMY_NAMES[event.army])))}
            </span>
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}

const POINT_ROWS: [MessageDescriptor, string][] = [
  [msg`Pawn`, '1'],
  [msg`Knight`, '3'],
  [msg`Bishop or rook`, '5'],
  [msg`Queen`, '9'],
  [msg`Promoted queen`, '1'],
  [msg`Checkmate a player`, '20'],
  [msg`Check two kings at once`, '5'],
  [msg`Stuck on your turn, not in check`, '20'],
];

/** "?" next to the scores: what each thing is worth in Free for all. */
function PointsHint() {
  const { t } = useLingui();
  return (
    <InfoHint title={msg`How points work`} label={msg`How points work`}>
      <p>
        <Trans>Points go to whoever makes the capture or the checkmate. Most points at the end wins.</Trans>
      </p>
      <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 text-sm">
        {POINT_ROWS.map(([what, points]) => (
          <Fragment key={what.id}>
            <dt>{t(what)}</dt>
            <dd className="text-right font-display font-semibold tabular-nums">+{points}</dd>
          </Fragment>
        ))}
      </dl>
      <p className="mt-2">
        <Trans>Grey pieces are worth 0. Checking with a queen gives less for double checks.</Trans>
      </p>
    </InfoHint>
  );
}

/** A seat's clock as a corner tile shows it: plain digits sized to the tile. */
function CornerClock({ seatId }: { seatId: string }) {
  const reading = useSeatClock(seatId);
  const { session } = useSeatContext();
  if (!reading) return null;
  return (
    <Clock
      ms={reading.ms}
      running={reading.running}
      since={reading.since}
      lowMs={LOW_MS}
      yours={session.yourSeats.includes(seatId)}
      size="sm"
      className="h-auto min-w-0 rounded-[0.4em] border-0 px-[0.3em] py-[0.15em] text-[length:max(10px,17cqw)] leading-none [&>svg]:hidden"
    />
  );
}

/** "You're Blue": your army's color, said in words next to its swatch. */
function YouAre({ army }: { army: FourArmy }) {
  const { t } = useLingui();
  const name = t(ARMY_NAMES[army]);
  return (
    <span className="arcade-label flex shrink-0 items-center gap-1.5 text-xs" style={{ '--army': ARMY_COLORS[army] } as CSSProperties}>
      <span className="size-3.5 rounded-full border-2 border-ink bg-(--army)" aria-hidden />
      <Trans>You're {name}</Trans>
    </span>
  );
}

/** Turns go Red, Blue, Yellow, Green: four bars in army colors, the one on turn outlined. */
function TurnOrder({ game }: { game: FourPlayerView }) {
  const { t } = useLingui();
  return (
    <Panel className="flex flex-col gap-2.5 px-4 py-3">
      <span className="arcade-label flex items-center gap-1.5 text-sm text-accent">
        <Trans>Turn order</Trans>
        {game.you && <PremoveHint />}
      </span>
      <ol className="grid grid-cols-4 gap-1.5">
        {FOUR_ARMIES.map((army) => {
          const out = game.players[army].status !== 'active';
          const name = t(ARMY_NAMES[army]);
          // A 1v1v1's empty seat never played, so it isn't "out": it's the open corner.
          const label =
            game.turn === army
              ? t`${name}, on turn`
              : game.players[army].reason === 'empty'
                ? t`${name}, open ground`
                : out
                  ? t`${name}, out`
                  : name;
          return (
            <li
              key={army}
              aria-label={label}
              aria-current={game.turn === army || undefined}
              style={{ background: out ? 'var(--surface-3)' : ARMY_COLORS[army] }}
              className="h-4 rounded-md border-3 border-ink aria-[current]:outline-3 aria-[current]:outline-offset-1 aria-[current]:outline-white"
            />
          );
        })}
      </ol>
    </Panel>
  );
}

/** "?" for premoves: queue your next move while the others play. */
function PremoveHint() {
  return (
    <InfoHint title={msg`Premoves`} label={msg`What's a premove?`}>
      <p>
        <Trans>
          While the others play, tap one of your pieces and then a square to queue your next move. It plays the moment your turn comes, if
          it's still allowed.
        </Trans>
      </p>
      <p className="mt-2">
        <Trans>Tap the piece again, tap anywhere else or right-click to cancel. You can turn premoves off in Settings.</Trans>
      </p>
    </InfoHint>
  );
}

/** Under the board while a premove waits, so it's clear what the purple arrow means. */
function PremoveCaption() {
  return (
    <p className="min-w-0 flex-1 text-xs leading-tight font-bold text-[rgb(190_160_255)]">
      <Trans>Premove set: it plays on your turn. Tap elsewhere to cancel.</Trans>
    </p>
  );
}

/** The cross-shaped board with a corner badge per army, the players in turn order, the scores and resign or claim. */
export function FourPlayerGame({ session, game, send, Seat, wide, clocks, frame }: GameViewProps<'fourplayer'>) {
  const { t } = useLingui();
  const bottom = game.you ?? 'red';
  const sides = sidesFor(bottom);
  const { pieces, lastMove, onMove, pending, playing, premove } = useFourPlay(session, game, send);
  useMoveSounds(game);
  const checked = FOUR_ARMIES.filter((a) => game.players[a].inCheck);
  const endMarks = useMemo(() => endMarksOf(game.pieces, game.outcome, game.lastMove), [game.pieces, game.outcome, game.lastMove]);
  // A 1v1v1 leaves one seat empty: it has no player card, only its empty corner on the board.
  const order = CLOCKWISE.map((side) => sides[side]).filter((army) => game.players[army].reason !== 'empty');
  const threePlayers = order.length === 3;
  const subtitle = (army: FourArmy) => {
    if (game.variant === 'ffa') return t`${plural(game.players[army].points, { one: '# point', other: '# points' })}`;
    const name = t(ARMY_NAMES[army]);
    return army === 'red' || army === 'yellow' ? t`${name} · Red + Yellow` : t`${name} · Blue + Green`;
  };
  const banner = game.outcome && <FourEndBanner variant={game.variant} outcome={game.outcome} players={game.players} />;
  const byBoard = clocks === 'board';
  // Every corner says who plays that army, with its clock, and marks yours.
  const { cue } = useSeatContext();
  const players = Object.fromEntries(
    order.map((army) => {
      const seat = session.seats.find((s) => s.id === army);
      return [
        army,
        {
          name: seat?.user?.name ?? t`Open seat`,
          you: game.you === army,
          cue: game.you === army ? cue : null,
          clock: session.clocks ? <CornerClock seatId={army} /> : undefined,
        },
      ];
    }),
  );
  const ticker = (
    <div className="flex min-h-9 min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      {game.you && byBoard && <YouAre army={game.you} />}
      {game.variant === 'ffa' && (
        <span className="arcade-label flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
          <Trans>Points</Trans>
          <PointsHint />
        </span>
      )}
      {premove.current ? <PremoveCaption /> : <EventTicker game={game} />}
    </div>
  );

  return frame({
    boardTurns: FOUR_ARMIES.indexOf(bottom) as BoardTurns,
    board: (
      <div className="relative size-full">
        <FourPlayerBoard
          pieces={pieces}
          bottom={bottom}
          legalMoves={pending ? NO_MOVES : game.legalMoves}
          onMove={playing ? onMove : undefined}
          premove={premove}
          lastMove={lastMove}
          checked={checked}
          endMarks={endMarks}
          corners={cornerBadges(game, players)}
          reserve={0}
          className="w-full"
        />
        <CenterEndBadge result={session.result} />
      </div>
    ),
    top: !wide && !byBoard && (
      <div className={cn('grid gap-2', threePlayers ? 'grid-cols-3' : 'grid-cols-4')}>
        {order.map((army) => (
          <Seat key={army} seatId={army} size="tile" noClock />
        ))}
      </div>
    ),
    bottom: !wide && (banner || ticker),
    left: byBoard ? (
      <TurnOrder game={game} />
    ) : (
      // Each corner already shows its army's clock.
      order.map((army) => <Seat key={army} seatId={army} size="md" bar noClock subtitle={subtitle(army)} />)
    ),
    side: (
      <div className="flex flex-1 flex-col justify-center gap-3">
        {banner}
        {!byBoard && <TurnOrder game={game} />}
        {ticker}
      </div>
    ),
    controls: playing && (
      <ActionRow>
        {game.canClaim && (
          <Button className={ACTION_BUTTON} onClick={() => void send({ type: 'claim' })}>
            <TrophyIcon /> <Trans>Claim win</Trans>
          </Button>
        )}
        <ConfirmButton
          variant="secondary"
          className={RESIGN_BUTTON}
          title={msg`Resign?`}
          description={
            game.variant === 'teams'
              ? msg`Your team loses this one.`
              : msg`Your army turns grey and your king wanders off on its own. Your points still count.`
          }
          illustration="raisedHand"
          confirmLabel={msg`Resign`}
          onConfirm={() => void send({ type: 'resign' })}
        >
          <FlagIcon /> <Trans>Resign</Trans>
        </ConfirmButton>
      </ActionRow>
    ),
  });
}

/** PiP: the board beside the players in turn order, and why it ended once it's over. */
export function FourPlayerCompact({ session, game, send, Seat }: CompactViewProps<'fourplayer'>) {
  const bottom = game.you ?? 'red';
  const { pieces, lastMove, premove } = useFourPlay(session, game, send);
  useMoveSounds(game);
  const endMarks = useMemo(() => endMarksOf(game.pieces, game.outcome, game.lastMove), [game.pieces, game.outcome, game.lastMove]);
  const armies = FOUR_ARMIES.filter((army) => game.players[army].reason !== 'empty');
  return (
    <div className="flex h-full items-center gap-2 p-1">
      <div className="relative w-[calc(100dvh-12px)] shrink-0">
        <FourPlayerBoard
          pieces={pieces}
          bottom={bottom}
          premove={premove}
          lastMove={lastMove}
          checked={FOUR_ARMIES.filter((a) => game.players[a].inCheck)}
          endMarks={endMarks}
          reserve={12}
          className="rounded-xl p-0.5"
        />
        <CenterEndBadge result={session.result} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 self-stretch">
        {game.outcome && <FourEndBanner variant={game.variant} outcome={game.outcome} players={game.players} compact />}
        {armies.map((army) => (
          <div key={army} className="flex min-w-0 items-center gap-1.5">
            <span
              className="grid h-6 min-w-7 place-items-center rounded-lg px-1 font-display text-sm font-bold text-zinc-900 tabular-nums"
              style={{
                backgroundColor: ARMY_COLORS[army],
                opacity: game.players[army].status === 'active' && game.outcome?.loser !== army ? 1 : 0.45,
              }}
            >
              {game.variant === 'ffa' ? game.players[army].points : ''}
            </span>
            <Seat seatId={army} size="sm" className="min-w-0 flex-1" />
          </div>
        ))}
        <CompactResult />
      </div>
    </div>
  );
}
