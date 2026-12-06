import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { SeatView, SessionView } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowLeftIcon, CheckIcon, CrownIcon, PlayIcon, PlusIcon, TimerIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { type ReactNode, useEffect } from 'react';
import { toast } from 'sonner';
import { isDiscord } from '@/lib/discord';
import { track } from '@/lib/telemetry';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { type Tint, tintStyle } from '@/ui/kit/tints';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Tip } from '@/ui/tooltip';
import { withModeUi } from '../modes/registry';
import { InviteButton } from '../room/InviteButton';
import { useRoom } from '../room/RoomProvider';
import { useWebRoom } from '../room/store';
import { roomRefOfId, tableRoomState } from './sessionRoom';
import { seatTeams, tableHeadline, teamCaption } from './teams';

export interface WaitingRoomProps {
  session: SessionView;
  /** The mode's name and settings summary, for the title ("Bughouse table", "3+0"). */
  label: string;
  describe: string;
  minPlayers: number;
  teamTint: (team: string) => Tint;
  /** One card per team with a Join button, for modes whose team seats are interchangeable. */
  groupByTeam: boolean;
  teamLabel: (team: string) => string;
  /** The mode's rules button. */
  rules: ReactNode;
}

/** A table filling up: sit (or join a team), toggle ready, and the host starts once everyone is set. */
export function WaitingRoom({ session, label, describe, minPlayers, teamTint, groupByTeam, teamLabel, rules }: WaitingRoomProps) {
  const trpc = useTRPC();
  const me = useUser();
  const { t } = useLingui();
  const note = withModeUi(session, (ui, s) => ui.tableNote?.(s) ?? null);
  const onError = (err: unknown) => toast.error(errorMessage(err));
  const sit = useMutation(trpc.sessions.sit.mutationOptions({ onError }));
  const stand = useMutation(trpc.sessions.stand.mutationOptions({ onError }));
  const ready = useMutation(trpc.sessions.ready.mutationOptions({ onError }));
  const start = useMutation(
    trpc.sessions.start.mutationOptions({ onSuccess: () => track('table', { action: 'started', mode: session.mode }), onError }),
  );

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
  const missing = minPlayers - seated.length;
  const host = session.seats.find((s) => s.user && s.user.id === session.hostId)?.user;
  const teams = seatTeams(session.seats);
  // Every team a single seat (Free for all): one row of seats, no team panels.
  const solo = teams.every((t) => t.seats.length === 1);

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
    <div className="flex flex-col gap-5 pt-1 pb-2">
      <header className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-full items-center gap-2 sm:basis-auto">
          <Tip label={t`Back to the lobby`}>
            <Button asChild variant="quiet" size="icon-sm" aria-label={t`Back to the lobby`} className="shrink-0">
              <Link to="/play">
                <ArrowLeftIcon />
              </Link>
            </Button>
          </Tip>
          <div className="flex min-w-0 flex-col gap-1">
            <span className="arcade-label line-clamp-2 text-xs text-accent">
              {t(tableHeadline(host?.id === me.id ? null : (host?.name ?? null), describe))}
            </span>
            <h1 className="arcade-title text-3xl leading-none sm:text-4xl">
              <Trans>{label} table</Trans>
            </h1>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <InviteButton room={roomRefOfId(session.roomId)} />
          {rules}
        </div>
      </header>

      {groupByTeam ? (
        <div className="grid gap-4 md:grid-cols-2">
          {teams.map(({ team, seats }, i) => (
            <TeamCard key={team} {...shared} team={team} seats={seats} label={teamLabel(team)} tint={teamTint(team)} index={i} />
          ))}
        </div>
      ) : solo ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {session.seats.map((seat, i) => (
            <SeatTile key={seat.id} {...shared} seat={seat} tint={teamTint(seat.team)} index={i} />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {teams.map(({ team, seats }, i) => (
            <TeamPanel key={team} label={teamLabel(team)} caption={teamCaption(seats)} tint={teamTint(team)}>
              {seats.map((seat, j) => (
                <SeatTile key={seat.id} {...shared} seat={seat} tint={teamTint(seat.team)} index={i * seats.length + j} />
              ))}
            </TeamPanel>
          ))}
        </div>
      )}

      <Panel className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3.5">
        <TimerIcon className="size-6 shrink-0 text-accent" aria-hidden />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="arcade-label text-base">
            {missing > 0 ? t`Need ${missing} more` : (session.startProblem ?? (everyoneReady ? t`All set!` : t`Almost there`))}
          </span>
          <span className="flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
            {roomState === 'elsewhere' && !mine
              ? t`Open this table from its Activity to sit down.`
              : t(nextStep({ mine, isHost, canStart, hasFreeSeat: seated.length < session.seats.length }))}
            <InfoHint title={msg`How a table works`}>
              <Trans>
                Tap a free seat to sit down. Everyone seated taps Ready, then the host (the person who opened the table) presses Start.
                Stand up to leave your seat.
              </Trans>
            </InfoHint>
          </span>
          {note && <span className="text-sm font-bold text-accent">{t(note)}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-3 max-sm:w-full max-sm:[&>*]:flex-1">
          {mine && (
            <Button variant="secondary" onClick={() => stand.mutate({ id: session.id })}>
              <Trans>Stand up</Trans>
            </Button>
          )}
          {isHost && (
            <Button disabled={!canStart || start.isPending} onClick={() => start.mutate({ id: session.id })}>
              <PlayIcon /> <Trans>Start</Trans>
            </Button>
          )}
        </div>
      </Panel>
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
}): MessageDescriptor {
  if (isHost) return canStart ? msg`Everyone is ready. Press Start!` : msg`Start lights up once enough players are seated and ready.`;
  if (!mine) return hasFreeSeat ? msg`Tap a free seat to join.` : msg`This table is full. You can watch once it starts.`;
  return mine.ready ? msg`Waiting for the host to start.` : msg`Tap Ready when you are.`;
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

/** A team's half of the table: its name and colors, and its seats. */
function TeamPanel({ label, caption, tint, children }: { label: string; caption: string; tint: Tint; children: ReactNode }) {
  return (
    <section
      style={tintStyle(tint)}
      className="flex min-w-0 flex-col gap-3 rounded-[22px] border-3 border-ink bg-[color-mix(in_oklab,var(--tint)_12%,var(--card))] p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="arcade-label text-base text-(--tint)">{label}</h2>
        <span className="text-xs font-bold text-muted-foreground">{caption}</span>
      </div>
      <div className="grid grid-cols-2 gap-3">{children}</div>
    </section>
  );
}

/** Your own seat gets a Ready toggle (the host is always ready); everyone else's shows a chip. */
function ReadyControl({ seat, meId, isHost, toggleReady }: { seat: SeatView } & Pick<SeatActions, 'meId' | 'isHost' | 'toggleReady'>) {
  if (seat.user?.id === meId && !isHost) {
    return (
      <Button size="sm" variant={seat.ready ? 'primary' : 'secondary'} onClick={() => toggleReady(seat)}>
        <CheckIcon /> {seat.ready ? <Trans>Ready</Trans> : <Trans>Ready?</Trans>}
      </Button>
    );
  }
  return seat.ready ? (
    <Chip tint="primary">
      <Trans>Ready</Trans>
    </Chip>
  ) : (
    <Chip>
      <Trans>Not ready</Trans>
    </Chip>
  );
}

function SeatTile({ seat, tint, index, ...actions }: SeatActions & { seat: SeatView; tint: Tint; index: number }) {
  const { t } = useLingui();
  const { session, meId, canSit, joining, moving, sit } = actions;
  const seatName = seat.label;
  const motionProps = { initial: { y: 16, opacity: 0 }, animate: { y: 0, opacity: 1 }, transition: { delay: index * 0.05 } };
  if (!seat.user) {
    return (
      <motion.button
        {...motionProps}
        type="button"
        style={tintStyle(tint)}
        disabled={!canSit}
        aria-label={joining ? t`Joining ${seatName}` : moving ? t`Move to ${seatName}` : t`Sit at ${seatName}`}
        onClick={() => sit(seat.id)}
        className="flex min-h-40 min-w-0 flex-col items-center justify-center gap-2 rounded-[18px] border-3 border-dashed border-(--tint) bg-[color-mix(in_oklab,var(--tint)_8%,transparent)] p-3 text-(--tint) outline-none transition-colors enabled:hover:bg-[color-mix(in_oklab,var(--tint)_16%,transparent)] focus-visible:ring-4 focus-visible:ring-ring/60 disabled:opacity-50"
      >
        <PlusIcon className="size-8" strokeWidth={2.5} aria-hidden />
        <span className="arcade-label text-sm">
          {joining ? <Trans>Joining…</Trans> : moving ? <Trans>Move here</Trans> : <Trans>Sit here</Trans>}
        </span>
        <span className="text-xs font-bold text-muted-foreground">{seat.label}</span>
      </motion.button>
    );
  }
  const you = seat.user.id === meId;
  return (
    <motion.div {...motionProps} style={tintStyle(tint)} className="min-w-0">
      <Panel
        glow={you ? tint : undefined}
        className="flex min-h-40 flex-col items-center justify-center gap-2 bg-[#24154d] p-3 text-center"
        title={seat.label}
      >
        <UserAvatar user={seat.user} size="lg" connection={seat.connected ? 'online' : 'away'} />
        <span className="flex max-w-full items-center gap-1">
          <span className="arcade-label truncate text-[15px]">{you ? <Trans>You</Trans> : seat.user.name}</span>
          {session.hostId === seat.user.id && <CrownIcon className="size-4 shrink-0 text-star" aria-label={t`Host`} />}
        </span>
        <ReadyControl seat={seat} {...actions} />
      </Panel>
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
  const { t } = useLingui();
  const { session, meId, canSit, joining, sit } = actions;
  const members = seats.filter((s) => s.user);
  const free = seats.find((s) => !s.user);
  const onTeam = members.some((s) => s.user?.id === meId);
  return (
    <motion.section
      initial={{ y: 16, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ delay: index * 0.06 }}
      style={tintStyle(tint)}
      data-team={team}
      className={cn(
        'flex min-w-0 flex-col gap-3 rounded-[22px] border-3 border-ink bg-[color-mix(in_oklab,var(--tint)_12%,var(--card))] p-4',
        onTeam && 'shadow-[0_0_0_3px_var(--tint)]',
      )}
    >
      <div className="flex items-center gap-2">
        <h2 className="arcade-label min-w-0 flex-1 truncate text-base text-(--tint)">{label}</h2>
        <Chip>
          {members.length}/{seats.length}
        </Chip>
      </div>
      <ul className="flex flex-col gap-2">
        {members.map((seat) => (
          <li key={seat.id} className="flex min-w-0 items-center gap-2 rounded-[14px] border-3 border-ink bg-card p-1.5 pr-2">
            <UserAvatar user={seat.user!} size="sm" connection={seat.connected ? 'online' : 'away'} />
            <span className="arcade-label min-w-0 flex-1 truncate text-sm">
              {seat.user!.id === meId ? <Trans>You</Trans> : seat.user!.name}
            </span>
            {session.hostId === seat.user!.id && <CrownIcon className="size-4 shrink-0 text-star" aria-label={t`Host`} />}
            <ReadyControl seat={seat} {...actions} />
          </li>
        ))}
        {members.length === 0 && (
          <li className="text-sm font-semibold text-muted-foreground">
            <Trans>Nobody yet</Trans>
          </li>
        )}
      </ul>
      {!onTeam && (
        <Button size="sm" disabled={!free || !canSit} onClick={() => free && sit(free.id)}>
          <PlusIcon /> {joining ? <Trans>Joining…</Trans> : free ? <Trans>Join {label}</Trans> : <Trans>Full</Trans>}
        </Button>
      )}
    </motion.section>
  );
}
