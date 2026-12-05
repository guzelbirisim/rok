import { i18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { Side } from '@rok/rules';
import type { BughouseBoardId, BughouseBoardView, BughouseHint, BughouseLegal, BughouseView, SessionViewOf } from '@rok/shared';
import { ArrowLeftRightIcon, FlagIcon, HourglassIcon, TrophyIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type ComponentType, type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Board8 } from '@/boards/Board8';
import { DragGhost, DropLayer, PieceArt, Pocket } from '@/boards/Pocket';
import { playSound } from '@/lib/sound';
import { useElementSize } from '@/lib/useElementSize';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { TipBanner } from '@/ui/kit/HelpSheet';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { Tip } from '@/ui/tooltip';
import { BoardEndMarks } from '../../session/FinalMarks';
import { FlagOverlay } from '../../session/FlagOverlay';
import { GiveTimeButton } from '../../session/GiveTimeButton';
import { CompactResult } from '../../session/ResultPanel';
import { PAUSED_LABEL, RESIGN_BUTTON } from '../shared/GameActions';
import type { CompactViewProps, GameViewProps, SeatProps } from '../types';
import { HintArt, HintChips, hintText } from './hints';
import { bughouseTeamLabel } from './index';
import { soloPlayer } from './solo';
import { boardEndOutcome, otherBoardNote } from './teamEnding';
import { type BoardPlay, useBoardPlay } from './useBoardPlay';

type Session = SessionViewOf<'bughouse'>;

const other = (side: Side): Side => (side === 'white' ? 'black' : 'white');
const otherBoard = (id: BughouseBoardId): BughouseBoardId => (id === 'a' ? 'b' : 'a');
const teamLabel = (team: string) => i18n._(bughouseTeamLabel(team));

const PROMOTED: CSSProperties = { boxShadow: 'inset 0 0 0 3px rgb(255 225 77 / 0.85)' };
// Same purple as Board8's premoves, so a queued drop reads like a queued move.
const QUEUED: CSSProperties = { background: 'rgb(155 108 255 / 0.55)' };
const REFUSED: CSSProperties = { background: 'rgb(255 59 107 / 0.6)' };

function squareStyles(board: BughouseBoardView, play: BoardPlay | null): Record<string, CSSProperties> {
  const styles: Record<string, CSSProperties> = Object.fromEntries(board.promoted.map((sq) => [sq, PROMOTED]));
  if (play?.queuedDrop) styles[play.queuedDrop.square] = QUEUED;
  if (play?.droppedDrop) styles[play.droppedDrop.square] = REFUSED;
  return styles;
}

const highlight = (move: BughouseBoardView['lastMove']) => (move ? { from: move.from ?? move.to, to: move.to } : null);

/** The viewer's color on `id`, or null when they don't play that board. */
function colorOn(game: BughouseView, id: BughouseBoardId): Side | null {
  const seat = game.you?.seats.find((s) => s.startsWith(id));
  return seat ? (seat.endsWith('white') ? 'white' : 'black') : null;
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
    toast(`${partnerName}: ${i18n._(hintText(latest.hint))}`);
  }, [latest, partnerName]);
  const freshId = fresh?.id;
  useEffect(() => {
    if (freshId === undefined) return;
    const timer = setTimeout(() => setFresh(null), 6_000);
    return () => clearTimeout(timer);
  }, [freshId]);
  return fresh;
}

/** A pocket above or below a board, with the player's name in front where no seat card says it (wide screens). */
function PocketRow({
  name,
  pocket,
  color,
  play,
  hint,
}: {
  name?: string;
  pocket: BughouseBoardView['pockets']['white'];
  color: Side;
  play?: BoardPlay | null;
  hint?: ReactNode;
}) {
  const usable = play && play.color === color;
  return (
    <div className={cn('flex min-w-0 items-center gap-3', name ? 'h-11' : 'h-10')}>
      {name && <span className="arcade-label w-14 shrink-0 truncate text-sm">{name}</span>}
      <Pocket pocket={pocket} color={color} control={usable ? play.control : null} droppable={usable ? play.dropSquares : undefined} />
      {hint}
    </div>
  );
}

/**
 * Phones: a seat as one slim line (name, clock, team bar) plus "+30 s" when it's the viewer's opponent,
 * so the big board keeps the height a full seat card would take.
 */
function PlayerStrip({ session, seatId, Seat }: { session: Session; seatId: string; Seat: ComponentType<SeatProps> }) {
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <Seat seatId={seatId} size="sm" bar className="min-w-0 flex-1" />
      {session.giveTimeTo === seatId && <GiveTimeButton sessionId={session.id} className="h-8" />}
    </div>
  );
}

/** A small notice across the top of a board. */
function BoardPill({ small, icon, wrap, children }: { small?: boolean; icon?: ReactNode; wrap?: boolean; children: ReactNode }) {
  return (
    <motion.span
      initial={{ y: -8, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      className={cn(
        'arcade-label pointer-events-none absolute top-2 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-full border-2 border-ink bg-warning text-ink',
        // The ending note wraps, and shrinks on a small board (the PlayBoard is a size container) so most of the position stays visible.
        wrap
          ? 'w-max max-w-[92%] rounded-[12px] text-center @max-[18rem]:px-2 @max-[18rem]:py-0.5 @max-[18rem]:text-[10px]'
          : 'whitespace-nowrap',
        small ? 'px-2 py-0.5 text-[10px] [&_svg]:size-3' : 'px-3 py-1 text-xs [&_svg]:size-4',
        '[&_svg]:shrink-0',
      )}
    >
      {icon ?? <HourglassIcon aria-hidden />} {children}
    </motion.span>
  );
}

/** What a board says across its top: paused for a flag, waiting for a piece, or why the match ended elsewhere. */
function BoardNotice({
  session,
  game,
  board,
  small,
  noteless,
}: {
  session: Session;
  game: BughouseView;
  board: BughouseBoardView;
  small?: boolean;
  noteless?: boolean;
}) {
  const { t } = useLingui();
  const pending = session.flagPending;
  if (pending) {
    const here = board.seats.white === pending.flagged || board.seats.black === pending.flagged;
    return small ? <BoardPill small>{here ? t`Out of time` : t`Paused`}</BoardPill> : null;
  }
  const note = otherBoardNote(game.outcome, board.id, teamLabel);
  if (note)
    return noteless ? null : (
      <BoardPill small={small} wrap icon={<TrophyIcon aria-hidden />}>
        {t(note)}
      </BoardPill>
    );
  return board.waiting ? <BoardPill small={small}>{t`Waiting for a piece`}</BoardPill> : null;
}

/** The final marks on a board: how it ended there, or the team result when it ended on the other board. */
function EndMarks({ game, board, orientation }: { game: BughouseView; board: BughouseBoardView; orientation: Side }) {
  return <BoardEndMarks fen={board.fen} orientation={orientation} outcome={boardEndOutcome(game.outcome, board.id)} />;
}

/** The queued drop's piece, faded on its square. */
function QueuedDropMark({ play, orientation }: { play: BoardPlay; orientation: Side }) {
  const queued = play.queuedDrop;
  if (!queued || !play.color) return null;
  const file = queued.square.charCodeAt(0) - 97;
  const rank = Number(queued.square[1]) - 1;
  const col = orientation === 'white' ? file : 7 - file;
  const row = orientation === 'white' ? 7 - rank : rank;
  return (
    <div className="pointer-events-none absolute inset-0 z-10 grid grid-cols-8 grid-rows-8">
      <div style={{ gridColumn: col + 1, gridRow: row + 1 }}>
        <PieceArt role={queued.role} color={play.color} className="size-full opacity-60" />
      </div>
    </div>
  );
}

/** One board the viewer may play: moves, drops, premoves of both kinds, and the end marks. */
function PlayBoard({
  session,
  game,
  board,
  play,
  legal,
  orientation,
  sounds,
  flags,
  noteless,
}: {
  session: Session;
  game: BughouseView;
  board: BughouseBoardView;
  play: BoardPlay;
  legal: BughouseLegal;
  orientation: Side;
  sounds?: boolean;
  /** Where a pending flag is answered (the big board). */
  flags?: boolean;
  noteless?: boolean;
}) {
  const shown = play.shown;
  const selected = play.control.selected;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: right-click cancels a queued drop, like Board8's premoves; Escape does too.
    <div
      className="@container relative size-full"
      onContextMenu={(e) => {
        if (!play.queuedDrop) return;
        e.preventDefault();
        play.cancelDrop();
      }}
    >
      <Board8
        fen={shown?.fen ?? board.fen}
        orientation={orientation}
        movable={play.myTurn && !selected && legal.moves.length > 0 ? play.color : null}
        onMove={play.color ? play.onMove : undefined}
        premove={play.color ? play.premove : undefined}
        onSquareTap={play.queuedDrop ? play.cancelDrop : undefined}
        lastMove={shown?.lastMove ?? highlight(board.lastMove)}
        squareStyles={squareStyles(board, play)}
        sounds={sounds}
        reserve={0}
        className="w-full"
        overlay={
          <>
            {play.color && (
              <DropLayer control={play.control} squares={selected ? play.dropSquares[selected] : []} orientation={orientation} />
            )}
            <QueuedDropMark play={play} orientation={orientation} />
            {flags && <FlagOverlay />}
            <EndMarks game={game} board={board} orientation={orientation} />
          </>
        }
      />
      <BoardNotice session={session} game={game} board={board} small={!flags} noteless={noteless} />
      {play.color && <DragGhost drag={play.control.drag} color={play.color} />}
    </div>
  );
}

/** Phones: the other board, small. Tap it to swap which board is big; it glows when a move of yours is due there. */
function MiniBoard({
  session,
  game,
  board,
  orientation,
  label,
  yourMove,
  onSwap,
}: {
  session: Session;
  game: BughouseView;
  board: BughouseBoardView;
  orientation: Side;
  label: string;
  yourMove: boolean;
  onSwap: () => void;
}) {
  const { t } = useLingui();
  return (
    <div className="flex w-20 shrink-0 flex-col items-center gap-1">
      <div
        className={cn('relative w-full rounded-xl', yourMove && 'animate-pulse shadow-[0_0_0_3px_var(--primary),0_0_18px_var(--primary)]')}
      >
        <Board8
          fen={board.fen}
          orientation={orientation}
          lastMove={highlight(board.lastMove)}
          squareStyles={squareStyles(board, null)}
          sounds={false}
          reserve={0}
          className="w-full"
          overlay={<EndMarks game={game} board={board} orientation={orientation} />}
        />
        <BoardNotice session={session} game={game} board={board} small noteless />
        <button
          type="button"
          aria-label={t`Show this board big`}
          onClick={onSwap}
          className="absolute inset-0 z-10 flex items-end justify-end rounded-xl p-1 outline-none focus-visible:ring-4 focus-visible:ring-ring/60"
        >
          <span className="grid size-7 place-items-center rounded-full border-2 border-ink bg-card text-foreground [&_svg]:size-4">
            <ArrowLeftRightIcon aria-hidden />
          </span>
        </button>
      </div>
      <span className={cn('arcade-label text-center text-[10px]', yourMove ? 'text-primary' : 'text-muted-foreground')}>
        {yourMove ? t`Your move here` : label}
      </span>
    </div>
  );
}

/** Both boards, all four seats and pockets, drops, premoves, partner chat and resign. In a 2v1 the solo player plays both boards. */
export function BughouseGame({ session, game, send, Seat, wide, frame }: GameViewProps<'bughouse'>) {
  const { t } = useLingui();
  const you = game.you;
  const solo = soloPlayer(session);
  const soloMe = (you?.seats.length ?? 0) > 1;
  const playing = you !== null && session.status === 'active';
  const paused = session.flagPending !== null;
  const short = useMediaQuery('(max-height: 640px)');
  const plays: Record<BughouseBoardId, BoardPlay> = {
    a: useBoardPlay(game.boards.a, colorOn(game, 'a'), game.legal.a, playing, send),
    b: useBoardPlay(game.boards.b, colorOn(game, 'b'), game.legal.b, playing, send),
  };
  const homeId: BughouseBoardId = you?.board ?? 'a';
  const homeColor: Side = you?.color ?? 'white';
  const orientationOf = (id: BughouseBoardId): Side => colorOn(game, id) ?? (id === homeId ? homeColor : other(homeColor));

  const [bigId, setBigId] = useState<BughouseBoardId>(homeId);
  const smallId = otherBoard(bigId);
  const swap = () => setBigId(smallId);
  // A flag pauses both boards: show the one where time ran out big, where the answer is given.
  const flaggedBoard = session.flagPending && (session.flagPending.flagged.startsWith('a') ? 'a' : 'b');
  useEffect(() => {
    if (flaggedBoard) setBigId(flaggedBoard);
  }, [flaggedBoard]);

  const big = game.boards[bigId];
  const bigPlay = plays[bigId];
  const bigOrientation = orientationOf(bigId);
  const small = game.boards[smallId];
  const smallPlay = plays[smallId];
  const smallOrientation = orientationOf(smallId);
  useDropSounds(big);

  const partnerSeat = you && !soloMe ? game.boards[otherBoard(homeId)].seats[other(homeColor)] : null;
  const partnerName = session.seats.find((s) => s.id === partnerSeat)?.user?.name ?? t`Partner`;
  const partnerHint = usePartnerHint(game, partnerSeat, partnerName);
  const [hintCooldown, setHintCooldown] = useState(false);

  function sendHint(hint: BughouseHint) {
    setHintCooldown(true);
    setTimeout(() => setHintCooldown(false), 1_000);
    void send({ type: 'hint', hint }).then((ok) => ok && toast.success(t`Sent to your partner`));
  }

  // Show a pending drop as already gone from the pocket.
  const pocketsOf = (board: BughouseBoardView, play: BoardPlay) => {
    const drop = play.shown?.drop;
    if (!drop || !play.color) return board.pockets;
    return { ...board.pockets, [play.color]: { ...board.pockets[play.color], [drop]: board.pockets[play.color][drop] - 1 } };
  };
  const bigPockets = pocketsOf(big, bigPlay);
  const hasPieces = bigPlay.color !== null && Object.values(bigPockets[bigPlay.color]).some((n) => n > 0);

  const nameOf = (board: BughouseBoardView, color: Side) => {
    const seat = session.seats.find((s) => s.id === board.seats[color]);
    if (seat && session.yourSeats.includes(seat.id)) return t`You`;
    return seat?.user?.name ?? t`Open`;
  };
  const seatLine = (board: BughouseBoardView, color: Side) => {
    const seat = session.seats.find((s) => s.id === board.seats[color]);
    const team = teamLabel(seat?.team ?? 'team2');
    return color === 'white' ? t`White · ${team}` : t`Black · ${team}`;
  };
  const smallLabel = soloMe ? t`Other board` : smallId === homeId ? t`Your board` : t`Partner`;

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
            <HintArt hint={partnerHint.hint} color={other(homeColor)} />
          </span>
          {partnerName}: {t(hintText(partnerHint.hint))}
        </motion.div>
      )}
    </AnimatePresence>
  );

  const twoVOneHint = solo && (
    <InfoHint title={msg`2v1`} label={msg`What's 2v1?`}>
      <Trans>
        With three players, the one alone on a team plays both of its boards, each with its own clock. Pieces they capture on one board land
        in their own pocket on the other board.
      </Trans>
    </InfoHint>
  );
  const chatHint = (
    <InfoHint title={msg`Partner chat`} label={msg`What do these buttons do?`}>
      <Trans>Quick messages your partner sees right away. Tap a piece to ask them to capture one for you.</Trans>
    </InfoHint>
  );
  const chips = playing && !soloMe && <HintChips color={homeColor} disabled={hintCooldown || paused} onSend={sendHint} />;
  const soloLine = soloMe && playing && (
    <span className="flex min-w-0 flex-1 items-center gap-1.5 text-sm font-bold text-muted-foreground">
      <span className="min-w-0 truncate">
        <Trans>You play both boards</Trans>
      </span>
      {twoVOneHint}
    </span>
  );
  const resign = playing && (
    <Tip label={paused ? t(PAUSED_LABEL) : t`Give up for your team`}>
      <ConfirmButton
        variant="secondary"
        size={wide ? 'md' : 'icon'}
        className={wide ? RESIGN_BUTTON : 'size-10 shrink-0 text-warning'}
        disabled={paused}
        aria-label={t`Resign`}
        title={msg`Resign for your team?`}
        description={soloMe ? msg`Both of your boards lose this match.` : msg`Both of you lose this match.`}
        illustration="raisedHand"
        confirmLabel={msg`Resign`}
        onConfirm={() => void send({ type: 'resign' })}
      >
        <FlagIcon /> {wide && <Trans>Resign</Trans>}
      </ConfirmButton>
    </Tip>
  );
  const pocketHint = bigPlay.color !== null && playing && (
    <InfoHint title={msg`Your pocket`} label={msg`What's the pocket?`}>
      <Trans>
        Pieces your partner captured for you. On your turn, tap one and then an empty square to drop it instead of moving. Pawns can't go on
        the first or last row.
      </Trans>{' '}
      <Trans>
        While your opponent thinks, you can premove: queue one move or drop. It plays the moment it's your turn, if it's still allowed. Tap
        anywhere else to cancel it.
      </Trans>
    </InfoHint>
  );

  const board = (
    <div className="relative size-full">
      <PlayBoard session={session} game={game} board={big} play={bigPlay} legal={game.legal[bigId]} orientation={bigOrientation} flags />
      {!wide && bubble}
    </div>
  );
  // Wide screens name the pocket's owner beside it (the seat cards sit in another column); phones have the strip right there.
  const topPocket = (
    <PocketRow
      name={wide ? nameOf(big, other(bigOrientation)) : undefined}
      pocket={bigPockets[other(bigOrientation)]}
      color={other(bigOrientation)}
      play={bigPlay}
    />
  );
  const bottomPocket = (
    <PocketRow
      name={wide ? nameOf(big, bigOrientation) : undefined}
      pocket={bigPockets[bigOrientation]}
      color={bigOrientation}
      play={bigPlay}
      hint={pocketHint}
    />
  );

  // Tips take turns (TipBanner queues them): what 2v1 means, then how to drop.
  const soloName = solo?.user.name ?? '';
  const tip = (
    <>
      {solo && (
        <TipBanner id="bughouse-2v1" illustration="people">
          {soloMe ? (
            <Trans>You play both boards alone, each with its own clock. Tap the small board to switch.</Trans>
          ) : (
            <Trans>2v1: {soloName} plays both boards alone, each with its own clock.</Trans>
          )}
        </TipBanner>
      )}
      {playing && hasPieces && (
        <TipBanner id="bughouse-drops">
          <Trans>New piece! Tap it in your pocket, then an empty square to drop it.</Trans>
        </TipBanner>
      )}
    </>
  );

  if (wide) {
    // Short windows (1260x555 with a tip open) get the smaller cards, so Resign never scrolls out of the column.
    const seatSize = short ? 'md' : 'lg';
    return frame({
      board,
      top: topPocket,
      bottom: (
        <div className="flex flex-col gap-2">
          {bottomPocket}
          {tip}
        </div>
      ),
      left: (
        <SmallBoardPanel
          session={session}
          game={game}
          board={small}
          play={smallPlay}
          orientation={smallOrientation}
          label={soloMe ? t`Your other board` : smallId === homeId ? t`Your board` : t`Partner board`}
          onSwap={swap}
          Seat={Seat}
          line={seatLine}
        >
          {bubble}
        </SmallBoardPanel>
      ),
      side: (
        <div className={cn('flex flex-1 flex-col justify-center', short ? 'gap-3' : 'gap-4')}>
          <Seat seatId={big.seats[other(bigOrientation)]} size={seatSize} subtitle={seatLine(big, other(bigOrientation))} />
          <Seat seatId={big.seats[bigOrientation]} size={seatSize} subtitle={seatLine(big, bigOrientation)} />
          {chips && (
            <Panel className="flex flex-col gap-2 p-3">
              <span className="flex items-center gap-1.5">
                <span className="arcade-label min-w-0 flex-1 text-sm text-accent">
                  <Trans>Team chat</Trans>
                </span>
                {chatHint}
              </span>
              {chips}
            </Panel>
          )}
          {solo && (
            <Panel className="flex items-center gap-2 p-3 text-sm font-bold text-muted-foreground">
              <span className="min-w-0 flex-1">
                {soloMe ? <Trans>You play both boards</Trans> : <Trans>{soloName} plays both boards</Trans>}
              </span>
              {twoVOneHint}
            </Panel>
          )}
        </div>
      ),
      controls: resign,
    });
  }

  // Phones: slim seat strips with the pockets next to the board, and one row of chat chips, so the big board stays readable at 360x640.
  return frame({
    board,
    top: (
      <div className="flex flex-col gap-2">
        {tip}
        <div className="flex items-end gap-2">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <PlayerStrip session={session} seatId={big.seats[other(bigOrientation)]} Seat={Seat} />
            {topPocket}
          </div>
          <MiniBoard
            session={session}
            game={game}
            board={small}
            orientation={smallOrientation}
            label={smallLabel}
            yourMove={smallPlay.myTurn && !paused}
            onSwap={swap}
          />
        </div>
      </div>
    ),
    bottom: (
      <div className="flex flex-col gap-1.5">
        {bottomPocket}
        <PlayerStrip session={session} seatId={big.seats[bigOrientation]} Seat={Seat} />
      </div>
    ),
    controls: playing && (
      <div className="flex w-full items-center justify-between gap-2">
        {chips ? (
          <div className="flex min-w-0 flex-1 items-center gap-1">
            {chips}
            {chatHint}
          </div>
        ) : (
          soloLine
        )}
        {resign}
      </div>
    ),
  });
}

/** Wide screens, left: the other board with its two players. The solo player of a 2v1 plays on it right there. */
function SmallBoardPanel({
  session,
  game,
  board,
  play,
  orientation,
  label,
  onSwap,
  Seat,
  line,
  children,
}: {
  session: Session;
  game: BughouseView;
  board: BughouseBoardView;
  play: BoardPlay;
  orientation: Side;
  label: string;
  onSwap: () => void;
  Seat: ComponentType<SeatProps>;
  line: (board: BughouseBoardView, color: Side) => string;
  children: ReactNode;
}) {
  const { t } = useLingui();
  // The board takes whatever height the column has left, and the pockets give way on short screens
  // (1260x555 with a tip open), so both seats always fit. The panel's own height comes from the column,
  // not its content, so hiding the pockets can't flip it back.
  const [panelRef, panel] = useElementSize<HTMLDivElement>();
  const [slotRef, slot] = useElementSize<HTMLDivElement>();
  const roomy = panel.height >= 300;
  const size = Math.floor(Math.min(slot.width, slot.height));
  const yourMove = play.myTurn && !session.flagPending;
  const pockets = (color: Side) => (
    <Pocket
      pocket={board.pockets[color]}
      color={color}
      size="sm"
      control={play.color === color ? play.control : null}
      droppable={play.color === color ? play.dropSquares : undefined}
    />
  );
  return (
    <div ref={panelRef} className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className={cn('arcade-label min-w-0 flex-1 truncate text-sm', yourMove ? 'text-primary' : 'text-accent')}>
          {yourMove ? t`Your move here` : label}
        </span>
        <Tip label={t`Show this board big`}>
          <button
            type="button"
            aria-label={t`Show this board big`}
            onClick={onSwap}
            className="grid size-7 shrink-0 place-items-center rounded-full border-2 border-ink bg-card text-foreground outline-none focus-visible:ring-4 focus-visible:ring-ring/60 [&_svg]:size-4"
          >
            <ArrowLeftRightIcon aria-hidden />
          </button>
        </Tip>
      </div>
      <Seat seatId={board.seats[other(orientation)]} size="sm" subtitle={line(board, other(orientation))} />
      {roomy && pockets(other(orientation))}
      <div ref={slotRef} className="flex min-h-0 flex-1 justify-center">
        {size >= 48 && (
          <div
            className={cn('shrink-0 rounded-xl', yourMove && 'shadow-[0_0_0_3px_var(--primary),0_0_22px_var(--primary)]')}
            style={{ width: size, height: size }}
          >
            {play.color ? (
              <PlayBoard
                session={session}
                game={game}
                board={board}
                play={play}
                legal={game.legal[board.id]}
                orientation={orientation}
                sounds={false}
              />
            ) : (
              <ViewBoard session={session} game={game} board={board} orientation={orientation} onSwap={onSwap} />
            )}
          </div>
        )}
      </div>
      {roomy && pockets(orientation)}
      <Seat seatId={board.seats[orientation]} size="sm" subtitle={line(board, orientation)} />
      {children}
    </div>
  );
}

/** A board the viewer only watches; tapping it makes it big. */
function ViewBoard({
  session,
  game,
  board,
  orientation,
  onSwap,
}: {
  session: Session;
  game: BughouseView;
  board: BughouseBoardView;
  orientation: Side;
  onSwap: () => void;
}) {
  const { t } = useLingui();
  return (
    <div className="relative size-full">
      <Board8
        fen={board.fen}
        orientation={orientation}
        lastMove={highlight(board.lastMove)}
        squareStyles={squareStyles(board, null)}
        sounds={false}
        reserve={0}
        className="w-full"
        overlay={<EndMarks game={game} board={board} orientation={orientation} />}
      />
      <BoardNotice session={session} game={game} board={board} small />
      <button
        type="button"
        aria-label={t`Show this board big`}
        onClick={onSwap}
        className="absolute inset-0 z-10 rounded-xl outline-none focus-visible:ring-4 focus-visible:ring-ring/60"
      />
    </div>
  );
}

/** PiP: one board with its two seats and pockets: the viewer's (in a 2v1, the one where their move is due). */
export function BughouseCompact({ session, game, Seat }: CompactViewProps<'bughouse'>) {
  const { t } = useLingui();
  const home = game.you?.board ?? 'a';
  const due = (['a', 'b'] as const).find(
    (id) => game.legal[id].moves.length > 0 || Object.values(game.legal[id].drops).some((s) => s.length > 0),
  );
  const id = due ?? home;
  const board = game.boards[id];
  const bottom: Side = colorOn(game, id) ?? (id === home ? (game.you?.color ?? 'white') : other(game.you?.color ?? 'white'));
  const top = other(bottom);
  const note = otherBoardNote(game.outcome, id, teamLabel);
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
              <EndMarks game={game} board={board} orientation={bottom} />
            </>
          }
          reserve={12}
          className="max-h-full w-auto rounded-xl p-0.5"
        />
        {note ? (
          <BoardPill small icon={<TrophyIcon aria-hidden />}>
            {t`Ended on the other board`}
          </BoardPill>
        ) : (
          board.waiting && !session.flagPending && <BoardPill small>{t`Waiting for a piece`}</BoardPill>
        )}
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
