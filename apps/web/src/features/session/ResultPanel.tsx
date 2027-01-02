import type { I18n, MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { Color, ModeId, PublicUser, SessionView } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { DoorOpenIcon, FilmIcon, RotateCcwIcon, SearchIcon, SwordsIcon, TrophyIcon } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useContext, useEffect } from 'react';
import { toast } from 'sonner';
import type { IllustrationName } from '@/assets/illustrations';
import { playSound } from '@/lib/sound';
import { track } from '@/lib/telemetry';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { useCelebration } from '@/ui/kit/Celebration';
import { Chip } from '@/ui/kit/Chip';
import type { TermId } from '@/ui/kit/glossary';
import { HrefLink } from '@/ui/kit/HrefLink';
import { Illustration } from '@/ui/kit/Illustration';
import { Term } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { type PieceColor, SideMark } from '@/ui/kit/PlayerChip';
import { FirstWinInvite } from '../community/CommunityInvite';
import { SurveySlot } from '../experiments/SurveySlot';
import { useSearchActions, useSearchPick } from '../hub/useSearch';
import { modeInfo, withModeUi } from '../modes/registry';
import { RatingChangeLine } from '../rating/RatingChangeLine';
import { PlayerMenu } from '../safety/PlayerMenu';
import { FinalPauseContext } from './finalPause';
import { type ModeReasons, outcomeFor, reasonText, type ViewerOutcome } from './outcome';
import { useSeatContext } from './Seat';

const HEADLINES: Record<ViewerOutcome, { title: MessageDescriptor; illustration: IllustrationName }> = {
  win: { title: msg`You won!`, illustration: 'trophy' },
  loss: { title: msg`So close!`, illustration: 'dizzyFace' },
  draw: { title: msg`It's a draw`, illustration: 'handshake' },
  aborted: { title: msg`Game aborted`, illustration: 'ghost' },
  watched: { title: msg`Game over`, illustration: 'crown' },
};

/** Winner names for spectators, from the winning teams' seats. */
function winnerNames(session: SessionView, i18n: I18n): string {
  const names = session.seats.filter((s) => session.result?.winners.includes(s.team) && s.user).map((s) => s.user!.name);
  return new Intl.ListFormat(i18n.locale).format([...new Set(names)]);
}

function headline(session: SessionView, outcome: ViewerOutcome, i18n: I18n): string {
  if (outcome === 'watched' && session.result?.kind === 'win') {
    const names = winnerNames(session, i18n);
    return i18n._(msg`${names} won`);
  }
  if (outcome === 'watched' && session.result?.kind === 'draw') return i18n._(HEADLINES.draw.title);
  return i18n._(HEADLINES[outcome].title);
}

/** The color the winners played, when they all played one (not Bughouse, where a team has both). */
function winnerColor(session: SessionView, seatColor: (seatId: string) => PieceColor | undefined): PieceColor | undefined {
  const { result } = session;
  if (result?.kind !== 'win') return undefined;
  const colors = new Set(session.seats.filter((s) => result.winners.includes(s.team)).map((s) => seatColor(s.id)));
  return colors.size === 1 ? [...colors][0] : undefined;
}

/** The color the viewer played in a one on one game, or null for someone watching. */
function viewerColor(session: SessionView): Color | null {
  const seat = session.yourSeats[0];
  return seat === 'white' || seat === 'black' ? seat : null;
}

type ActionSize = 'sm' | 'md';

/** The rematch button in its current state: ask, waiting, accept, or gone. */
function RematchButton({ session, size }: { session: SessionView; size: ActionSize }) {
  const trpc = useTRPC();
  const me = useUser();
  const rematch = useMutation(trpc.sessions.rematch.mutationOptions({ onError: (err) => toast.error(errorMessage(err)) }));
  const { requestedBy, left } = session.rematch;
  if (session.yourSeats.length === 0 || session.tournamentId) return null;
  if (left.length > 0) {
    return (
      <Button variant="secondary" size={size} disabled>
        <DoorOpenIcon /> {left.includes(me.id) ? <Trans>You left</Trans> : <Trans>They left</Trans>}
      </Button>
    );
  }
  const asked = requestedBy.includes(me.id);
  const theyAsked = requestedBy.some((id) => id !== me.id);
  if (asked) {
    return (
      <Button variant="secondary" size={size} disabled>
        <RotateCcwIcon className="animate-spin [animation-direction:reverse] [animation-duration:2s]" /> <Trans>Waiting…</Trans>
      </Button>
    );
  }
  return (
    <Button
      size={size}
      variant={theyAsked ? 'primary' : 'accent'}
      className={theyAsked ? 'animate-wiggle' : undefined}
      disabled={rematch.isPending}
      onClick={() => {
        track('rematch', { action: theyAsked ? 'accepted' : 'offered', mode: session.mode });
        rematch.mutate({ id: session.id });
      }}
    >
      <RotateCcwIcon /> {theyAsked ? <Trans>Rematch? Yes!</Trans> : <Trans>Rematch</Trans>}
    </Button>
  );
}

/**
 * A short phone keeps the result in one row of buttons, so the final position above stays big: the
 * secondary ones show just their icon there (screen readers still hear the word).
 */
const SHORT_PHONE_ICON_ONLY = '[@media(max-height:700px)_and_(max-width:639px)]:sr-only';

const firstGameId = (session: SessionView) => session.gameIds[0];

function ResultActions({ session, onLeave, size = 'md' }: { session: SessionView; onLeave: () => void; size?: ActionSize }) {
  const ui = modeInfo(session.mode);
  // The mode's hook takes its own mode's session, which `session.mode` picked (TypeScript can't correlate the union).
  const useGameId = (ui.useResultGameId ?? firstGameId) as (session: SessionView) => string | undefined;
  const storedId = useGameId(session);
  const gameId = ui.replays === false ? undefined : storedId;
  const rematch = withModeUi(session, (mode, s) => mode.canRematch?.(s) ?? true);
  const searchNext = outsideOpponent(session) !== undefined && !session.tournamentId && session.mode === 'standard' && session.config.rated;
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-3">
      {searchNext && <NewOpponentButton sessionId={session.id} size={size} />}
      {rematch && <RematchButton session={session} size={size} />}
      {session.tournamentId && (
        <Button asChild variant="accent" size={size}>
          <HrefLink href={`/tournaments/${session.tournamentId}`}>
            <TrophyIcon /> <Trans>Back to tournament</Trans>
          </HrefLink>
        </Button>
      )}
      {gameId && <StoredGameLinks mode={session.mode} gameId={gameId} size={size} />}
      <Button variant="quiet" size={size} onClick={onLeave}>
        <DoorOpenIcon />{' '}
        <span className={SHORT_PHONE_ICON_ONLY}>
          <Trans>Lobby</Trans>
        </span>
      </Button>
    </div>
  );
}

/** The other player of a game that belongs to no room: someone from elsewhere, to report or never meet again. */
function outsideOpponent(session: SessionView): PublicUser | undefined {
  if (session.roomId !== null || session.yourSeats.length === 0) return undefined;
  const others = session.seats.filter((s) => s.user && !session.yourSeats.includes(s.id));
  return others.length === 1 ? (others[0]?.user ?? undefined) : undefined;
}

/** Straight into the next search, with the clocks picked last. That's a no to a rematch: one asked for earlier mustn't start later. */
function NewOpponentButton({ sessionId, size }: { sessionId: string; size: ActionSize }) {
  const trpc = useTRPC();
  const { search, pending } = useSearchActions();
  const times = useSearchPick((s) => s.times);
  const navigate = useNavigate();
  const leave = useMutation(
    trpc.sessions.leave.mutationOptions({
      // Without an answer the search goes on all the same: the server never starts a rematch for someone in a game.
      onSettled: () => {
        search(times);
        void navigate({ to: '/play' });
      },
    }),
  );
  return (
    <Button size={size} disabled={pending || leave.isPending} onClick={() => leave.mutate({ id: sessionId })}>
      <SwordsIcon /> <Trans>New opponent</Trans>
    </Button>
  );
}

/** Replay and Review for a stored game of `mode`. */
export function StoredGameLinks({ mode, gameId, size = 'md' }: { mode: ModeId; gameId: string; size?: ActionSize }) {
  const ui = modeInfo(mode);
  return (
    <>
      <Button asChild variant="secondary" size={size}>
        <HrefLink href={`/games/${gameId}`}>
          <FilmIcon />{' '}
          <span className={SHORT_PHONE_ICON_ONLY}>
            <Trans>Replay</Trans>
          </span>
        </HrefLink>
      </Button>
      {/* The engine review reads plain chess: modes with their own replay screen have none, unless their records stay chess. */}
      {(!ui.ReplayView || ui.reviews) && (
        <Button asChild variant="secondary" size={size}>
          <HrefLink href={`/games/${gameId}/review`}>
            <SearchIcon />{' '}
            <span className={SHORT_PHONE_ICON_ONLY}>
              <Trans>Review</Trans>
            </span>
          </HrefLink>
        </Button>
      )}
    </>
  );
}

export interface ResultPanelProps {
  session: SessionView;
  /** True when the game ended while this screen was open: celebrate. False when opened afterwards. */
  justEnded: boolean;
  onLeave: () => void;
  /** A first win ever, won just now (`useFirstWin`): the Rok server invite goes under the buttons. */
  firstWin: boolean;
}

/**
 * End of game, where the game's buttons were (under the board, or in the right column), so the final
 * position stays in view. When it just happened it pops in with confetti or a wobbly sad face.
 */
export function ResultPanel({ session, justEnded, onLeave, firstWin }: ResultPanelProps) {
  const { i18n } = useLingui();
  const { seatColor } = useSeatContext();
  const outcome = outcomeFor(session);
  const reduced = useReducedMotion();
  const moment = justEnded && !reduced;
  useCelebration(justEnded && outcome === 'win');
  useEffect(() => {
    if (justEnded && outcome === 'loss') playSound('lose');
  }, [justEnded, outcome]);
  if (!outcome || !session.result) return null;
  const ratedGame = session.mode === 'standard' && session.config.rated ? session.gameIds[0] : undefined;
  const opponent = outsideOpponent(session);
  const winColor = (outcome === 'win' || outcome === 'watched') && seatColor && winnerColor(session, seatColor);

  return (
    <motion.div
      className="w-full"
      initial={moment ? { scale: 0.9, y: 16, opacity: 0 } : false}
      animate={{ scale: 1, y: 0, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 320, damping: 20 }}
    >
      <Panel
        glow={justEnded && outcome === 'win' ? 'primary' : undefined}
        className="flex w-full flex-col items-center gap-2.5 p-3 [@media(max-height:700px)]:gap-1.5 [@media(max-height:700px)]:p-2"
      >
        <span className="flex items-center gap-2.5 self-stretch">
          <motion.span
            className="shrink-0"
            animate={moment && outcome !== 'win' ? { rotate: [0, -8, 8, -4, 0] } : undefined}
            transition={{ duration: 1.2, delay: 0.2 }}
          >
            <Illustration name={HEADLINES[outcome].illustration} className="size-10 [@media(max-height:700px)]:size-8" />
          </motion.span>
          <span className="flex min-w-0 flex-col [@media(max-height:700px)]:flex-row [@media(max-height:700px)]:flex-wrap [@media(max-height:700px)]:items-baseline [@media(max-height:700px)]:gap-x-2">
            <span className="flex min-w-0 items-center gap-2">
              {winColor && <SideMark color={winColor} />}
              <span className={cn('arcade-title line-clamp-2 text-balance text-xl leading-tight', justEnded && 'animate-title-slam')}>
                {headline(session, outcome, i18n)}
              </span>
            </span>
            <span className="text-sm font-semibold text-muted-foreground">
              <ReasonLine
                reason={session.result.kind === 'aborted' ? 'aborted' : session.result.reason}
                modeReasons={modeInfo(session.mode).reasons}
                values={session.result.values}
              />
            </span>
          </span>
          {opponent && (
            <span className="ml-auto self-start">
              <PlayerMenu user={opponent} gameId={session.gameIds[0] ?? null} />
            </span>
          )}
        </span>
        {ratedGame && <RatingChangeLine gameId={ratedGame} side={viewerColor(session)} justEnded={justEnded} />}
        <ResultActions session={session} onLeave={onLeave} size="sm" />
        {justEnded && <FirstWinInvite occasion={session.id} first={firstWin} />}
        {justEnded && outcome !== 'aborted' && outcome !== 'watched' && <SurveySlot after="game" occasion={session.id} />}
      </Panel>
    </motion.div>
  );
}

const CHIP_TINT = { win: 'primary', loss: 'danger', draw: 'star', aborted: undefined, watched: 'accent' } as const;

/**
 * Picture-in-picture: the result as one chip, for the column beside the board. Shows once the final
 * position has had its moment.
 */
export function CompactResult() {
  const { i18n } = useLingui();
  const { session } = useSeatContext();
  const pausing = useContext(FinalPauseContext);
  const outcome = outcomeFor(session);
  if (!outcome || pausing) return null;
  return (
    <Chip role="status" tint={CHIP_TINT[outcome]} className="max-w-full self-center shadow-[0_3px_0_var(--ink)]">
      <span className="truncate">{headline(session, outcome, i18n)}</span>
    </Chip>
  );
}

/**
 * Which words of a reason line are chess terms a beginner can tap: [glossary id, the words to underline].
 * Each language's words must appear as written in that language's reason line, or the line shows plain.
 */
const REASON_TERMS: Partial<Record<string, [TermId, MessageDescriptor]>> = {
  checkmate: ['checkmate', msg({ message: 'checkmate', comment: 'Underlined inside "by checkmate"; must match that translation' })],
  resign: ['resign', msg({ message: 'resignation', comment: 'Underlined inside "by resignation"; must match that translation' })],
  timeout: ['flag', msg({ message: 'time', comment: 'Underlined inside "on time"; must match that translation' })],
  agreement: ['draw', msg({ message: 'agreement', comment: 'Underlined inside "by agreement"; must match that translation' })],
  stalemate: ['stalemate', msg({ message: 'stalemate', comment: 'Underlined inside "by stalemate"; must match that translation' })],
  insufficient: [
    'material',
    msg({ message: 'insufficient material', comment: 'Underlined inside "by insufficient material"; must match that translation' }),
  ],
  aborted: ['abort', msg({ message: 'before it really started', comment: 'Underlined: the whole "before it really started"' })],
};

/** "by checkmate" with the chess word explained on tap. */
function ReasonLine({ reason, modeReasons, values }: { reason: string; modeReasons?: ModeReasons; values?: Record<string, number> }) {
  const { i18n } = useLingui();
  const text = i18n._(reasonText(reason, modeReasons, values));
  const term = REASON_TERMS[reason];
  const words = term ? i18n._(term[1]) : '';
  const at = term ? text.indexOf(words) : -1;
  if (!term || at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <Term id={term[0]}>{words}</Term>
      {text.slice(at + words.length)}
    </>
  );
}
