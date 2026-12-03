import { aiLevel, type MoveInput, moveToUci, uciToMove } from '@chessdc/rules';
import { type Color, type PublicUser, RESIGN_VOTE, type SessionViewOf, type VoteView } from '@chessdc/shared';
import { Chess } from 'chess.js';
import { CheckIcon, DicesIcon, FlagIcon, VoteIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Board8 } from '@/boards/Board8';
import { RobotAvatar } from '@/lib/engine/RobotAvatar';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { Illustration } from '@/ui/kit/Illustration';
import { InfoHint } from '@/ui/kit/InfoHint';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Tip } from '@/ui/tooltip';
import { usePendingWrite } from '../shared/pendingWrite';
import type { CompactViewProps, GameViewProps } from '../types';
import { VoteArrows } from './VoteArrows';

type Send = GameViewProps<'vote'>['send'];
type Session = SessionViewOf<'vote'>;

/** Opponent strip above the board, gap included. */
const TOP_PX = 52;
/** Voting tray and roster under the board, gaps included. */
const TRAY_PX = 76;
const ROSTER_PX = 52;

const other = (color: Color): Color => (color === 'white' ? 'black' : 'white');
const teamName = (color: Color) => (color === 'white' ? 'Team White' : 'Team Black');

/** Milliseconds left until `deadlineAt` (server time), counted down locally from the latest view. */
function useTimeLeft(deadlineAt: number | null, serverNow: number): number | null {
  const [anchor, setAnchor] = useState(() => ({ deadlineAt, serverNow, at: Date.now() }));
  const [now, setNow] = useState(anchor.at);
  if (anchor.deadlineAt !== deadlineAt || anchor.serverNow !== serverNow) {
    const at = Date.now();
    setAnchor({ deadlineAt, serverNow, at });
    setNow(at);
  }
  useEffect(() => {
    if (deadlineAt === null) return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [deadlineAt]);
  if (deadlineAt === null) return null;
  return Math.max(0, deadlineAt - anchor.serverNow - (now - anchor.at));
}

/** The viewer's vote right away, until the server's view catches up. */
function useMyVote(game: VoteView, send: Send) {
  const ply = game.moves.length;
  const { pending, run } = usePendingWrite<string>(ply);
  const cast = (choice: string) => run(choice, () => send({ type: 'vote', choice, ply }));
  return { myVote: pending ?? game.myVote, cast };
}

function sanOf(fen: string, uci: string): string {
  try {
    return new Chess(fen).move(uciToMove(uci)).san;
  } catch {
    return uci;
  }
}

function usersOf(session: Session, seatIds: readonly string[]): { seatId: string; user: PublicUser; connected: boolean }[] {
  return session.seats.flatMap((s) => (s.user && seatIds.includes(s.id) ? [{ seatId: s.id, user: s.user, connected: s.connected }] : []));
}

function CountdownRing({ ms, totalMs, size = 52 }: { ms: number; totalMs: number; size?: number }) {
  const r = 20;
  const circumference = 2 * Math.PI * r;
  const fraction = Math.max(0, Math.min(1, ms / totalMs));
  const seconds = Math.ceil(ms / 1000);
  const low = seconds <= 5;
  return (
    <span
      className="relative inline-grid shrink-0 place-items-center"
      style={{ width: size, height: size }}
      role="timer"
      aria-label={`${seconds} seconds left`}
    >
      <svg viewBox="0 0 48 48" className="absolute inset-0 -rotate-90">
        <circle cx={24} cy={24} r={r} fill="none" stroke="var(--muted)" strokeWidth={6} />
        <circle
          cx={24}
          cy={24}
          r={r}
          fill="none"
          stroke={low ? 'var(--destructive)' : 'var(--tint, var(--primary))'}
          strokeWidth={6}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - fraction)}
          className="transition-[stroke-dashoffset] duration-200 ease-linear"
        />
      </svg>
      <span className={cn('font-display text-lg font-semibold tabular-nums', low && 'animate-pulse text-destructive')}>{seconds}</span>
    </span>
  );
}

/** Opponent strip: the other team's faces (or the computer) and what they're up to. */
function OpponentStrip({ session, game, side }: { session: Session; game: VoteView; side: Color }) {
  const theirTurn = !game.outcome && game.turn === side;
  const status =
    game.phase === 'thinking' && theirTurn ? (
      <span className="flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-sm font-semibold text-muted-foreground">
        <span className="animate-pulse">Thinking…</span>
      </span>
    ) : theirTurn ? (
      <span className="flex items-center gap-1 rounded-full bg-(--tint)/20 px-2 py-0.5 text-sm font-semibold">
        <VoteIcon className="size-4 text-(--tint)" aria-hidden />
        Voting {game.voteCount}/{game.members[side].length}
      </span>
    ) : null;

  if (game.computer === side) {
    return (
      <div className="flex h-11 w-full max-w-2xl items-center gap-2 rounded-2xl bg-card px-2">
        <RobotAvatar level={session.config.engineLevel} size="sm" thinking={theirTurn} className="size-8 rounded-lg [&_img]:size-7" />
        <span className="font-display font-semibold">Computer</span>
        <span className="truncate text-sm font-semibold text-muted-foreground">{aiLevel(session.config.engineLevel).name}</span>
        <span className="ml-auto">{status}</span>
      </div>
    );
  }
  const members = usersOf(session, game.members[side]);
  return (
    <div className="flex h-11 w-full max-w-2xl items-center gap-2 rounded-2xl bg-card px-2">
      <span className={cn('size-4 shrink-0 rounded-full ring-2 ring-border', side === 'white' ? 'bg-white' : 'bg-neutral-900')} />
      <span className="font-display font-semibold">{teamName(side)}</span>
      <div className="flex min-w-0 items-center">
        {members.slice(0, 6).map((m, i) => (
          <Tip key={m.seatId} label={m.user.name}>
            <span className={cn(i > 0 && '-ml-2')}>
              <UserAvatar user={m.user} size="xs" connection={m.connected ? 'online' : 'away'} />
            </span>
          </Tip>
        ))}
      </div>
      <span className="ml-auto">{status}</span>
    </div>
  );
}

/** The viewer's team (or White for spectators), with a check on everyone who voted. */
function Roster({ session, game, side }: { session: Session; game: VoteView; side: Color }) {
  const members = usersOf(session, game.members[side]);
  return (
    <div className="flex h-11 w-full max-w-2xl items-center gap-2 overflow-x-auto rounded-2xl bg-card px-2">
      <span className={cn('size-4 shrink-0 rounded-full ring-2 ring-border', side === 'white' ? 'bg-white' : 'bg-neutral-900')} />
      <span className="shrink-0 font-display font-semibold max-[420px]:hidden">{teamName(side)}</span>
      <div className="flex items-center gap-1.5">
        {members.map((m) => {
          const voted = game.voted?.includes(m.seatId) ?? false;
          const you = session.yourSeats.includes(m.seatId);
          return (
            <Tip key={m.seatId} label={`${m.user.name}${you ? ' (you)' : ''}${voted ? ' voted' : ''}`}>
              <span className="relative">
                <UserAvatar
                  user={m.user}
                  size="sm"
                  connection={m.connected ? 'online' : 'away'}
                  className={cn(you && 'ring-2 ring-(--tint) rounded-full')}
                />
                <AnimatePresence>
                  {voted && (
                    <motion.span
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      exit={{ scale: 0 }}
                      className="absolute -top-1 -right-1 grid size-4 place-items-center rounded-full bg-primary text-primary-foreground ring-2 ring-card"
                    >
                      <CheckIcon className="size-3" strokeWidth={4} aria-hidden />
                    </motion.span>
                  )}
                </AnimatePresence>
              </span>
            </Tip>
          );
        })}
      </div>
    </div>
  );
}

/** Countdown ring, the viewer's vote and the team's options for this vote. */
function VotingTray({
  session,
  game,
  myVote,
  cast,
  msLeft,
}: {
  session: Session;
  game: VoteView;
  myVote: string | null;
  cast: (choice: string) => void;
  msLeft: number | null;
}) {
  if (game.outcome) return null;
  const totalMs = session.config.voteSeconds * 1000;
  const myTeamVoting = game.you !== null && game.you === game.turn && game.phase === 'voting' && session.status === 'active';
  const lastRandom = game.moves.at(-1)?.by === 'random';
  const leader = game.tally?.[0];

  let title: string;
  let subtitle: string | null = null;
  if (game.phase === 'thinking') {
    title = 'Computer is thinking';
  } else if (myTeamVoting) {
    title = myVote === RESIGN_VOTE ? 'You voted to resign' : myVote ? `Your vote: ${sanOf(game.fen, myVote)}` : 'Tap a move to vote';
    subtitle =
      leader && leader.choice !== myVote
        ? `Leading: ${leader.choice === RESIGN_VOTE ? 'resign' : sanOf(game.fen, leader.choice)} (${leader.votes})`
        : myVote
          ? 'Change it any time'
          : null;
  } else {
    title = `${teamName(game.turn)} is voting`;
    subtitle = `${game.voteCount} voted so far`;
  }
  const nobodyVoted = lastRandom && !subtitle;
  if (nobodyVoted) subtitle = 'Nobody voted: random move';

  return (
    <div className="flex h-[68px] w-full max-w-2xl items-center gap-3 rounded-2xl bg-surface-2 px-2">
      {msLeft !== null ? <CountdownRing ms={msLeft} totalMs={totalMs} /> : <Illustration name="robot" className="size-12 animate-wiggle" />}
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate font-display text-lg font-semibold">{title}</span>
          <InfoHint title="How voting works" label="How does voting work?">
            Move a piece on the board to vote; you can change it. When the timer ends, or everyone has voted, the move with the most votes
            is played. A tie goes to the move voted for first. No votes means a random move.
          </InfoHint>
        </span>
        {subtitle && (
          <span className="flex items-center gap-1 truncate text-sm font-semibold text-muted-foreground">
            {nobodyVoted && <DicesIcon className="size-4 shrink-0" aria-hidden />}
            {subtitle}
          </span>
        )}
      </div>
      {myTeamVoting && (
        <ConfirmButton
          size="icon-sm"
          variant={myVote === RESIGN_VOTE ? 'danger' : 'secondary'}
          disabled={myVote === RESIGN_VOTE}
          aria-label="Vote to resign"
          title="Vote to resign?"
          description="If resigning gets the most votes, your team gives up."
          illustration="raisedHand"
          confirmLabel="Vote resign"
          onConfirm={() => cast(RESIGN_VOTE)}
        >
          <FlagIcon />
        </ConfirmButton>
      )}
    </div>
  );
}

/** The board with live vote arrows, the opponent strip, a voting tray with countdown, and the team roster. */
export function VoteGame({ session, game, send, reserve }: GameViewProps<'vote'>) {
  const { myVote, cast } = useMyVote(game, send);
  const msLeft = useTimeLeft(game.deadlineAt, session.serverNow);
  // Wide screens put the strips beside the board, so the board gets the height.
  const wide = useMediaQuery('(min-width: 1024px)');
  const bottom = game.you ?? 'white';
  const voting = game.legalMoves.length > 0 && session.status === 'active';
  const boardReserve = reserve + (wide ? 0 : TOP_PX + (game.outcome ? 0 : TRAY_PX) + ROSTER_PX);

  // The board never plays the move itself: it becomes a vote, shown as an arrow.
  function onMove(move: MoveInput): boolean {
    const uci = moveToUci(move);
    if (game.legalMoves.includes(uci)) cast(uci);
    return false;
  }

  // Show my pending vote before the server's tally includes it.
  const tally = game.tally ?? [];
  const shownTally = myVote && !game.tally?.some((t) => t.choice === myVote) ? [...tally, { choice: myVote, votes: 1 }] : tally;

  const opponent = <OpponentStrip session={session} game={game} side={other(bottom)} />;
  const tray = <VotingTray session={session} game={game} myVote={myVote} cast={cast} msLeft={msLeft} />;
  const roster = <Roster session={session} game={game} side={bottom} />;
  const board = (
    <div className="relative w-full">
      <Board8
        fen={game.fen}
        orientation={bottom}
        movable={voting ? game.turn : null}
        legalMoves={voting ? game.legalMoves : undefined}
        onMove={onMove}
        lastMove={game.lastMove}
        autoQueen
        reserve={boardReserve}
      />
      {!game.outcome && <VoteArrows tally={shownTally} myVote={myVote} orientation={bottom} reserve={boardReserve} />}
    </div>
  );

  if (wide) {
    return (
      <div className="flex w-full items-center justify-center gap-6">
        <div className="min-w-0 flex-1">{board}</div>
        <aside className="flex w-80 shrink-0 flex-col gap-3 self-stretch py-1">
          {opponent}
          <div className="flex flex-1 items-center">{tray}</div>
          {roster}
        </aside>
      </div>
    );
  }
  return (
    <div className="flex w-full flex-col items-center gap-2">
      {opponent}
      {board}
      {tray}
      {roster}
    </div>
  );
}

/** PiP: the board, the countdown and how many voted. */
export function VoteCompact({ session, game }: CompactViewProps<'vote'>) {
  const msLeft = useTimeLeft(game.deadlineAt, session.serverNow);
  const bottom = game.you ?? 'white';
  return (
    <div className="flex h-full items-center gap-3 p-1">
      <div className="relative h-full shrink-0">
        <Board8 fen={game.fen} orientation={bottom} lastMove={game.lastMove} reserve={12} className="max-h-full w-auto rounded-xl p-0.5" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col items-center justify-center gap-2">
        {msLeft !== null ? (
          <CountdownRing ms={msLeft} totalMs={session.config.voteSeconds * 1000} size={64} />
        ) : (
          <Illustration name={game.outcome ? 'trophy' : 'robot'} className="size-14" />
        )}
        {!game.outcome && (
          <span className="text-center font-display text-sm font-semibold">
            {game.phase === 'thinking'
              ? 'Computer thinking'
              : `${teamName(game.turn)}: ${game.voteCount}/${game.members[game.turn].length} voted`}
          </span>
        )}
      </div>
    </div>
  );
}
