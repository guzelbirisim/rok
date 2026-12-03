import type { SeatView, SessionView } from '@chessdc/shared';
import { useMutation } from '@tanstack/react-query';
import { CheckIcon, CrownIcon, PlayIcon, UserPlusIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { isDiscord } from '@/lib/discord';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { Illustration } from '@/ui/kit/Illustration';
import { InfoHint } from '@/ui/kit/InfoHint';
import { type Tint, tintStyle } from '@/ui/kit/tints';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { useRoom } from '../room/RoomProvider';
import { useWebRoom } from '../room/store';
import { roomRefOfId, tableRoomState } from './sessionRoom';
import { seatTeams } from './teams';

export interface WaitingRoomProps {
  session: SessionView;
  minPlayers: number;
  teamTint: (team: string) => Tint;
  /** One card per team with a Join button, for modes whose team seats are interchangeable. */
  groupByTeam: boolean;
  teamLabel: (team: string) => string;
}

/** A table filling up: sit (or join a team), toggle ready, and the host starts once everyone is set. */
export function WaitingRoom({ session, minPlayers, teamTint, groupByTeam, teamLabel }: WaitingRoomProps) {
  const trpc = useTRPC();
  const me = useUser();
  const onError = (err: unknown) => toast.error(errorMessage(err));
  const sit = useMutation(trpc.sessions.sit.mutationOptions({ onError }));
  const stand = useMutation(trpc.sessions.stand.mutationOptions({ onError }));
  const ready = useMutation(trpc.sessions.ready.mutationOptions({ onError }));
  const start = useMutation(trpc.sessions.start.mutationOptions({ onError }));

  // Sitting needs presence in the table's room. Opened from a link, the tab may not be in it yet:
  // enter it (website rooms) and keep Sit disabled until the room says we're there.
  const { snapshot } = useRoom();
  const roomState = tableRoomState(session.roomId, snapshot?.roomId ?? null, isDiscord);
  useEffect(() => {
    const ref = roomRefOfId(session.roomId);
    if (roomState === 'joining' && ref?.kind === 'web') useWebRoom.getState().open(ref.code);
  }, [roomState, session.roomId]);

  const mine = session.seats.find((s) => s.user?.id === me.id);
  const seated = session.seats.filter((s) => s.user);
  const isHost = session.hostId === me.id;
  const everyoneReady = seated.every((s) => s.ready);
  const canStart = isHost && seated.length >= minPlayers && !session.startProblem && everyoneReady;

  const shared: SeatActions = {
    session,
    meId: me.id,
    isHost,
    canSit: roomState === 'here' && !sit.isPending,
    joining: roomState === 'joining',
    moving: !!mine,
    sit: (seatId) => sit.mutate({ id: session.id, seatId }),
    toggleReady: (seat) => ready.mutate({ id: session.id, ready: !seat.ready }),
  };

  return (
    <div className="flex flex-col items-center gap-5 py-2">
      <div className="flex items-center gap-3">
        <Illustration name="hourglass" className="size-12 animate-wiggle" />
        <div className="flex flex-col">
          <span className="font-display text-2xl font-semibold">
            {seated.length < minPlayers
              ? `Need ${minPlayers - seated.length} more`
              : (session.startProblem ?? (everyoneReady ? 'All set!' : 'Almost there'))}
          </span>
          <span className="flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
            {seated.length}/{session.seats.length} seated
            <InfoHint title="How a table works">
              Tap a free seat to sit down. Everyone seated taps Ready, then the host (the person who opened the table) presses Start. Stand
              up to leave your seat.
            </InfoHint>
          </span>
        </div>
      </div>

      {groupByTeam ? (
        <div className="grid w-full max-w-xl grid-cols-1 gap-3 min-[420px]:grid-cols-2">
          {seatTeams(session.seats).map(({ team, seats }, i) => (
            <TeamCard key={team} {...shared} team={team} seats={seats} label={teamLabel(team)} tint={teamTint(team)} index={i} />
          ))}
        </div>
      ) : (
        <div className={cn('grid w-full max-w-xl gap-3', session.seats.length > 2 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2')}>
          {session.seats.map((seat, i) => (
            <SeatTile key={seat.id} {...shared} seat={seat} tint={teamTint(seat.team)} index={i} />
          ))}
        </div>
      )}

      {roomState === 'elsewhere' && !mine ? (
        <span className="text-sm font-semibold text-muted-foreground">Open this table from its Activity to sit down.</span>
      ) : (
        <span className="text-center text-sm font-semibold text-muted-foreground">
          {nextStep({ mine, isHost, canStart, hasFreeSeat: seated.length < session.seats.length })}
        </span>
      )}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {mine && (
          <Button variant="secondary" onClick={() => stand.mutate({ id: session.id })}>
            Stand up
          </Button>
        )}
        {isHost && (
          <Button size="lg" disabled={!canStart || start.isPending} onClick={() => start.mutate({ id: session.id })}>
            <PlayIcon /> Start
          </Button>
        )}
      </div>
    </div>
  );
}

/** One line telling the viewer what to do now. */
function nextStep({
  mine,
  isHost,
  canStart,
  hasFreeSeat,
}: {
  mine: SeatView | undefined;
  isHost: boolean;
  canStart: boolean;
  hasFreeSeat: boolean;
}): string {
  if (isHost) return canStart ? 'Everyone is ready. Press Start!' : 'Start lights up once enough players are seated and ready.';
  if (!mine) return hasFreeSeat ? 'Tap a free seat to join.' : 'This table is full. You can watch once it starts.';
  return mine.ready ? 'Waiting for the host to start.' : 'Tap Ready when you are.';
}

interface SeatActions {
  session: SessionView;
  meId: string;
  isHost: boolean;
  canSit: boolean;
  /** Still entering the table's room. */
  joining: boolean;
  /** The viewer already sits somewhere at this table. */
  moving: boolean;
  sit: (seatId: string) => void;
  toggleReady: (seat: SeatView) => void;
}

/** Your own seat gets a Ready toggle (the host is always ready); everyone else's shows a badge. */
function ReadyControl({ seat, meId, isHost, toggleReady }: { seat: SeatView } & Pick<SeatActions, 'meId' | 'isHost' | 'toggleReady'>) {
  if (seat.user?.id === meId && !isHost) {
    return (
      <Button size="sm" variant={seat.ready ? 'primary' : 'secondary'} onClick={() => toggleReady(seat)}>
        <CheckIcon /> {seat.ready ? 'Ready' : 'Ready?'}
      </Button>
    );
  }
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 font-display text-xs font-semibold whitespace-nowrap',
        seat.ready ? 'bg-primary text-primary-foreground' : 'bg-surface-2 text-muted-foreground',
      )}
    >
      {seat.ready && <CheckIcon className="size-3.5" />}
      {seat.ready ? 'Ready' : 'Not ready'}
    </span>
  );
}

function SeatTile({ seat, tint, index, ...actions }: SeatActions & { seat: SeatView; tint: Tint; index: number }) {
  const { session, meId, canSit, joining, moving, sit } = actions;
  return (
    <motion.div
      initial={{ y: 16, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ delay: index * 0.05 }}
      style={tintStyle(tint)}
      className={cn(
        'flex min-w-0 flex-col items-center gap-2 rounded-3xl p-3 text-center',
        seat.user
          ? 'bg-[linear-gradient(160deg,color-mix(in_oklab,var(--tint)_45%,var(--card))_0%,var(--card)_100%)] shadow-soft'
          : 'border-2 border-dashed border-(--tint)/60 bg-card/40',
        seat.user?.id === meId && 'ring-4 ring-(--tint)',
      )}
    >
      <span title={seat.label} className="w-full truncate font-display text-sm leading-tight font-semibold text-(--tint)">
        {seat.label}
      </span>
      {seat.user ? (
        <>
          <UserAvatar user={seat.user} size="xl" connection={seat.connected ? 'online' : 'away'} />
          <span className="flex max-w-full items-center gap-1 font-display text-lg font-semibold">
            <span className="truncate">{seat.user.name}</span>
            {session.hostId === seat.user.id && <CrownIcon className="size-4 shrink-0 text-candy-yellow" aria-label="Host" />}
          </span>
          <ReadyControl seat={seat} {...actions} />
        </>
      ) : (
        <div className="grid flex-1 place-items-center py-4">
          <Button size="sm" variant="secondary" disabled={!canSit} onClick={() => sit(seat.id)}>
            <UserPlusIcon /> {joining ? 'Joining…' : moving ? 'Move here' : 'Sit'}
          </Button>
        </div>
      )}
    </motion.div>
  );
}

function TeamCard({
  team,
  seats,
  label,
  tint,
  index,
  ...actions
}: SeatActions & { team: string; seats: SeatView[]; label: string; tint: Tint; index: number }) {
  const { session, meId, canSit, joining, sit } = actions;
  const members = seats.filter((s) => s.user);
  const free = seats.find((s) => !s.user);
  const onTeam = members.some((s) => s.user?.id === meId);
  return (
    <motion.div
      initial={{ y: 16, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ delay: index * 0.06 }}
      style={tintStyle(tint)}
      data-team={team}
      className={cn(
        'flex min-w-0 flex-col gap-3 rounded-3xl bg-[linear-gradient(160deg,color-mix(in_oklab,var(--tint)_40%,var(--card))_0%,var(--card)_100%)] p-3 shadow-soft',
        onTeam && 'ring-4 ring-(--tint)',
      )}
    >
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-display text-xl font-semibold">{label}</span>
        <span className="rounded-full bg-black/25 px-2.5 py-0.5 font-display text-xs font-semibold">
          {members.length}/{seats.length}
        </span>
      </div>
      <ul className="flex flex-col gap-2">
        {members.map((seat) => (
          <li key={seat.id} className="flex min-w-0 items-center gap-2">
            <UserAvatar user={seat.user!} size="sm" connection={seat.connected ? 'online' : 'away'} />
            <span className="min-w-0 flex-1 truncate font-semibold">{seat.user!.name}</span>
            {session.hostId === seat.user!.id && <CrownIcon className="size-4 shrink-0 text-candy-yellow" aria-label="Host" />}
            <ReadyControl seat={seat} {...actions} />
          </li>
        ))}
        {members.length === 0 && <li className="text-sm font-semibold text-muted-foreground">Nobody yet</li>}
      </ul>
      {!onTeam && (
        <Button size="sm" disabled={!free || !canSit} onClick={() => free && sit(free.id)}>
          <UserPlusIcon /> {joining ? 'Joining…' : free ? `Join ${label}` : 'Full'}
        </Button>
      )}
    </motion.div>
  );
}
