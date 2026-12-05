import { aiLevel, type MoveInput, materialLead, moveToUci, uciToMove } from '@rok/rules';
import { type Color, type PublicUser, RESIGN_VOTE, type SessionViewOf, type VoteTally, type VoteView } from '@rok/shared';
import { Chess } from 'chess.js';
import { CheckIcon, DicesIcon, FlagIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type CSSProperties, useEffect, useState } from 'react';
import { Board8 } from '@/boards/Board8';
import { railsFor, useCaptureTrays } from '@/boards/captureTrays';
import { RobotAvatar } from '@/lib/engine/RobotAvatar';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { Chip } from '@/ui/kit/Chip';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { Illustration } from '@/ui/kit/Illustration';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Meter } from '@/ui/kit/Meter';
import { Panel } from '@/ui/kit/Panel';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Tip } from '@/ui/tooltip';
import { BoardEndMarks } from '../../session/FinalMarks';
import { CompactResult } from '../../session/ResultPanel';
import { ActionRow, RESIGN_BUTTON } from '../shared/GameActions';
import { usePendingWrite } from '../shared/pendingWrite';
import type { CompactViewProps, GameViewProps } from '../types';
import { tallyColor, VoteArrows } from './VoteArrows';
import { voteBlurb } from './voteText';

type Send = GameViewProps<'vote'>['send'];
type Session = SessionViewOf<'vote'>;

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

const choiceText = (fen: string, choice: string) => (choice === RESIGN_VOTE ? 'Resign' : sanOf(fen, choice));

function usersOf(session: Session, seatIds: readonly string[]): { seatId: string; user: PublicUser; connected: boolean }[] {
  return session.seats.flatMap((s) => (s.user && seatIds.includes(s.id) ? [{ seatId: s.id, user: s.user, connected: s.connected }] : []));
}

/** Seconds left as a ring that empties, "0:12" in the middle. */
function CountdownRing({ ms, totalMs, size }: { ms: number; totalMs: number; size: number }) {
  const r = 20;
  const circumference = 2 * Math.PI * r;
  const fraction = Math.max(0, Math.min(1, ms / totalMs));
  const seconds = Math.ceil(ms / 1000);
  const low = seconds <= 5;
  const big = size >= 96;
  return (
    <span
      className="relative inline-grid shrink-0 place-items-center"
      style={{ width: size, height: size }}
      role="timer"
      aria-label={`${seconds} seconds left`}
    >
      <svg viewBox="0 0 48 48" className="absolute inset-0 -rotate-90">
        <circle cx={24} cy={24} r={r} fill="none" stroke="var(--ink)" strokeWidth={7} />
        <circle
          cx={24}
          cy={24}
          r={r}
          fill="none"
          stroke={low ? 'var(--destructive)' : 'var(--primary)'}
          strokeWidth={5}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - fraction)}
          className="transition-[stroke-dashoffset] duration-200 ease-linear"
        />
      </svg>
      <span className={cn('font-display tabular-nums', big ? 'text-[34px]' : 'text-lg', low && 'animate-pulse text-destructive')}>
        {big ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : seconds}
      </span>
    </span>
  );
}

/** One side: the computer, or the team's faces, and what it's up to. */
function TeamStrip({ session, game, side }: { session: Session; game: VoteView; side: Color }) {
  const theirTurn = !game.outcome && game.turn === side;
  const status =
    game.phase === 'thinking' && theirTurn ? (
      <Chip className="animate-pulse">Thinking…</Chip>
    ) : theirTurn ? (
      <Chip tint="pink">
        Voting {game.voteCount}/{game.members[side].length}
      </Chip>
    ) : null;

  if (game.computer === side) {
    return (
      <Panel className="flex h-14 w-full items-center gap-2.5 px-2.5">
        <RobotAvatar level={session.config.engineLevel} size="sm" thinking={theirTurn} className="size-9 rounded-[10px] [&_img]:size-8" />
        <span className="flex min-w-0 flex-col">
          <span className="arcade-label text-sm">Computer</span>
          <span className="truncate text-xs font-bold text-muted-foreground">{aiLevel(session.config.engineLevel).name}</span>
        </span>
        <span className="ml-auto">{status}</span>
      </Panel>
    );
  }
  const members = usersOf(session, game.members[side]);
  return (
    <Panel className="flex h-14 w-full items-center gap-2.5 px-2.5">
      <span
        className={cn('size-4 shrink-0 rounded-full border-2 border-ink', side === 'white' ? 'bg-white' : 'bg-ink ring-2 ring-white/40')}
      />
      <span className="arcade-label shrink-0 text-sm">{teamName(side)}</span>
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
    </Panel>
  );
}

/** The viewer's team (or White for spectators), with a check on everyone who voted. */
function Roster({ session, game, side, className }: { session: Session; game: VoteView; side: Color; className?: string }) {
  const members = usersOf(session, game.members[side]);
  return (
    <div className={cn('flex min-w-0 flex-wrap items-center justify-center gap-1.5', className)}>
      {members.map((m) => {
        const voted = game.voted?.includes(m.seatId) ?? false;
        const you = session.yourSeats.includes(m.seatId);
        return (
          <Tip key={m.seatId} label={`${m.user.name}${you ? ' (you)' : ''}${voted ? ' voted' : ''}`}>
            <span className="relative">
              <UserAvatar user={m.user} size="sm" connection={m.connected ? 'online' : 'away'} className={cn(!voted && 'opacity-60')} />
              <AnimatePresence>
                {voted && (
                  <motion.span
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    exit={{ scale: 0 }}
                    className="absolute -top-1 -right-1 grid size-4 place-items-center rounded-full border-2 border-ink bg-primary text-ink"
                  >
                    <CheckIcon className="size-2.5" strokeWidth={4} aria-hidden />
                  </motion.span>
                )}
              </AnimatePresence>
            </span>
          </Tip>
        );
      })}
    </div>
  );
}

const VOTING_HINT = (
  <InfoHint title="How voting works" label="How does voting work?">
    Move a piece on the board to vote; you can change it. When the timer ends, or everyone has voted, the move with the most votes is
    played. A tie goes to the move voted for first. No votes means a random move.
  </InfoHint>
);

interface VoteState {
  session: Session;
  game: VoteView;
  myVote: string | null;
  cast: (choice: string) => void;
  msLeft: number | null;
  tally: VoteTally[];
}

/** The headline and second line for the vote: whose vote it is, the viewer's pick, what's leading. */
function voteLines({ session, game, myVote }: VoteState): { title: string; subtitle: string | null; random: boolean } {
  const myTeamVoting = game.you !== null && game.you === game.turn && game.phase === 'voting' && session.status === 'active';
  const leader = game.tally?.[0];
  let title: string;
  let subtitle: string | null = null;
  if (game.phase === 'thinking') {
    title = 'Computer is thinking';
  } else if (myTeamVoting) {
    title = myVote === RESIGN_VOTE ? 'You voted to resign' : myVote ? `Your vote: ${sanOf(game.fen, myVote)}` : 'Tap a move to vote';
    subtitle =
      leader && leader.choice !== myVote
        ? `Leading: ${choiceText(game.fen, leader.choice)} (${leader.votes})`
        : myVote
          ? 'Change it any time'
          : null;
  } else {
    title = `${teamName(game.turn)} is voting`;
    subtitle = `${game.voteCount} voted so far`;
  }
  const random = game.moves.at(-1)?.by === 'random' && !subtitle;
  return { title, subtitle: random ? 'Nobody voted: random move' : subtitle, random };
}

/** Phones: countdown, the vote's headline and the resign vote in one strip. */
function VotingTray(state: VoteState) {
  const { session, game, myVote, cast, msLeft } = state;
  if (game.outcome) return null;
  const { title, subtitle, random } = voteLines(state);
  return (
    <Panel className="flex h-[68px] w-full items-center gap-3 px-2.5">
      {msLeft !== null ? (
        <CountdownRing ms={msLeft} totalMs={session.config.voteSeconds * 1000} size={48} />
      ) : (
        <Illustration name="robot" className="size-11 animate-wiggle" />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="arcade-label truncate text-sm">{title}</span>
          {VOTING_HINT}
        </span>
        {subtitle && (
          <span className="flex items-center gap-1 truncate text-xs font-bold text-muted-foreground">
            {random && <DicesIcon className="size-4 shrink-0" aria-hidden />}
            {subtitle}
          </span>
        )}
      </div>
      <ResignVote game={game} session={session} myVote={myVote} cast={cast} compact />
    </Panel>
  );
}

function ResignVote({
  session,
  game,
  myVote,
  cast,
  compact,
}: Pick<VoteState, 'session' | 'game' | 'myVote' | 'cast'> & { compact?: boolean }) {
  const myTeamVoting = game.you !== null && game.you === game.turn && game.phase === 'voting' && session.status === 'active';
  if (!myTeamVoting) return null;
  return (
    <ConfirmButton
      size={compact ? 'icon-sm' : 'md'}
      variant="secondary"
      className={compact ? 'text-warning' : RESIGN_BUTTON}
      disabled={myVote === RESIGN_VOTE}
      aria-label="Vote to resign"
      title="Vote to resign?"
      description="If resigning gets the most votes, your team gives up."
      illustration="raisedHand"
      confirmLabel="Vote resign"
      onConfirm={() => cast(RESIGN_VOTE)}
    >
      <FlagIcon /> {!compact && (myVote === RESIGN_VOTE ? 'Voted resign' : 'Vote resign')}
    </ConfirmButton>
  );
}

/** Wide screens, left: the big countdown and who has voted. */
function VoteClockPanel(state: VoteState) {
  const { session, game, msLeft } = state;
  // Short windows (Discord's focused view in a call) keep the left column within the screen.
  const short = useMediaQuery('(max-height: 640px)');
  if (game.outcome) return null;
  const side = game.you ?? 'white';
  const { title, subtitle, random } = voteLines(state);
  const label = (
    <span className="arcade-label flex items-center gap-1.5 text-sm text-accent">
      {msLeft !== null ? 'Vote closes in' : title}
      {VOTING_HINT}
    </span>
  );
  const ring =
    msLeft !== null ? (
      <CountdownRing ms={msLeft} totalMs={session.config.voteSeconds * 1000} size={short ? 96 : 124} />
    ) : (
      <Illustration name="robot" className="size-20 animate-wiggle" />
    );
  const rest = (
    <>
      <span className="text-xs font-bold text-muted-foreground">
        {game.phase === 'voting' ? `${game.voteCount} of ${game.members[game.turn].length} have voted` : (subtitle ?? '')}
      </span>
      {msLeft !== null && subtitle && game.phase === 'voting' && (
        <span className="flex items-center gap-1 text-xs font-bold text-muted-foreground">
          {random && <DicesIcon className="size-4 shrink-0" aria-hidden />}
          {subtitle}
        </span>
      )}
      <Roster session={session} game={game} side={side} className={cn('max-w-full', short && 'justify-start')} />
    </>
  );
  // Short windows put the countdown beside the words, so the column under the title fits.
  return short ? (
    <Panel className="flex items-center gap-3 p-3">
      {ring}
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        {label}
        {rest}
      </div>
    </Panel>
  ) : (
    <Panel className="flex flex-col items-center gap-3 p-4 text-center">
      {label}
      {ring}
      {rest}
    </Panel>
  );
}

/** Wide screens, right: what the team is voting for, with bars in the same colors as the arrows. */
function TallyPanel(state: VoteState) {
  const { game, myVote, tally } = state;
  if (game.outcome) return null;
  const top = Math.max(1, ...tally.map((t) => t.votes));
  return (
    <Panel className="flex flex-col gap-2.5 p-4">
      <span className="arcade-label text-sm text-accent">{game.you === game.turn ? 'Your team says' : `${teamName(game.turn)} says`}</span>
      {tally.length === 0 ? (
        <p className="text-sm font-bold text-muted-foreground">
          {game.tally === null ? 'Only the voting team sees its votes.' : 'No votes yet.'}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {tally.map((t, rank) => {
            const mine = t.choice === myVote;
            return (
              <li
                key={t.choice}
                style={{ '--row': tallyColor(rank) } as CSSProperties}
                className={cn(
                  'flex flex-col gap-1.5 rounded-[14px] border-3 border-ink bg-muted px-3 py-2',
                  mine && 'border-(--row) bg-[color-mix(in_oklab,var(--row)_10%,var(--muted))]',
                )}
              >
                <span className="flex items-center gap-2.5">
                  <span className="w-14 shrink-0 font-display text-xl text-(--row)">{choiceText(game.fen, t.choice)}</span>
                  <Meter value={t.votes} max={top} tint="primary" label={`${t.votes} votes`} size="sm" className="[&>span]:bg-(--row)!" />
                  <span className="arcade-label w-4 shrink-0 text-right text-base">{t.votes}</span>
                </span>
                {mine && (
                  <Chip tint="primary" className="self-end">
                    Your vote
                  </Chip>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-xs font-bold text-muted-foreground">Move a piece on the board to suggest a different move.</p>
    </Panel>
  );
}

/** The board with live vote arrows, the countdown, the team's tally and who voted. */
export function VoteGame({ session, game, send, wide, frame }: GameViewProps<'vote'>) {
  const { myVote, cast } = useMyVote(game, send);
  const msLeft = useTimeLeft(game.deadlineAt, session.serverNow);
  const bottom = game.you ?? 'white';
  const voting = game.legalMoves.length > 0 && session.status === 'active';

  // The board never plays the move itself: it becomes a vote, shown as an arrow.
  function onMove(move: MoveInput): boolean {
    const uci = moveToUci(move);
    if (game.legalMoves.includes(uci)) cast(uci);
    return false;
  }

  // Show my pending vote before the server's tally includes it.
  const tally = game.tally ?? [];
  const shownTally = myVote && !game.tally?.some((t) => t.choice === myVote) ? [...tally, { choice: myVote, votes: 1 }] : tally;
  const { trays, flights } = useCaptureTrays(
    game.initialFen,
    game.moves.map((m) => m.uci),
  );
  const state: VoteState = { session, game, myVote, cast, msLeft, tally: shownTally };

  return frame({
    board: (
      <Board8
        fen={game.fen}
        orientation={bottom}
        movable={voting ? game.turn : null}
        legalMoves={voting ? game.legalMoves : undefined}
        onMove={onMove}
        lastMove={game.lastMove}
        flights={flights}
        autoQueen
        reserve={0}
        className="w-full"
        overlay={
          game.outcome ? (
            <BoardEndMarks fen={game.fen} orientation={bottom} outcome={game.outcome} />
          ) : (
            <VoteArrows tally={shownTally} orientation={bottom} />
          )
        }
      />
    ),
    rails: railsFor(trays, bottom),
    top: !wide && <TeamStrip session={session} game={game} side={other(bottom)} />,
    bottom: !wide && (
      <div className="flex flex-col gap-2.5">
        <VotingTray {...state} />
        <Panel className="flex min-h-12 items-center gap-2 px-2 py-1.5">
          <Roster session={session} game={game} side={bottom} className="flex-1" />
        </Panel>
      </div>
    ),
    left: (
      <>
        <p className="text-sm font-bold text-muted-foreground">
          {voteBlurb(game.opponent, game.you, aiLevel(session.config.engineLevel).name)}
        </p>
        <TeamStrip session={session} game={game} side={other(bottom)} />
        {game.outcome ? <TeamStrip session={session} game={game} side={bottom} /> : <VoteClockPanel {...state} />}
      </>
    ),
    side: (
      <div className="flex flex-1 flex-col justify-center gap-3">
        <TallyPanel {...state} />
        <ActionRow>
          <ResignVote session={session} game={game} myVote={myVote} cast={cast} />
        </ActionRow>
      </div>
    ),
  });
}

/** PiP: the board, the countdown and how many voted. */
export function VoteCompact({ session, game }: CompactViewProps<'vote'>) {
  const msLeft = useTimeLeft(game.deadlineAt, session.serverNow);
  const bottom = game.you ?? 'white';
  const lead = materialLead(game.fen);
  const leader: Color = lead > 0 ? 'white' : 'black';
  return (
    <div className="flex h-full items-center gap-3 p-1">
      <div className="relative h-full shrink-0">
        <Board8
          fen={game.fen}
          orientation={bottom}
          lastMove={game.lastMove}
          reserve={12}
          className="max-h-full w-auto rounded-xl p-0.5"
          overlay={<BoardEndMarks fen={game.fen} orientation={bottom} outcome={game.outcome} />}
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col items-center justify-center gap-2">
        {msLeft !== null ? (
          <CountdownRing ms={msLeft} totalMs={session.config.voteSeconds * 1000} size={64} />
        ) : (
          <Illustration name={game.outcome ? 'trophy' : 'robot'} className="size-14" />
        )}
        {!game.outcome && (
          <span className="arcade-label text-center text-xs">
            {game.phase === 'thinking'
              ? 'Computer thinking'
              : `${teamName(game.turn)}: ${game.voteCount}/${game.members[game.turn].length} voted`}
          </span>
        )}
        <CompactResult />
        {lead !== 0 && (
          <span className="arcade-label text-xs">
            {game.computer === leader ? 'Computer' : teamName(leader)} +{Math.abs(lead)}
          </span>
        )}
      </div>
    </div>
  );
}
