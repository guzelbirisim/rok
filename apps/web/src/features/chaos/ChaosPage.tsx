import type { ChaosConfig, ChaosQueueView, LobbySection, PublicUser, RoomRef, SessionSummary } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  CheckIcon,
  CrownIcon,
  DicesIcon,
  DoorOpenIcon,
  EyeIcon,
  FlaskConicalIcon,
  PlusIcon,
  SlidersHorizontalIcon,
  UsersIcon,
} from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { type ReactNode, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { isDiscord } from '@/lib/discord';
import { playSound } from '@/lib/sound';
import { track } from '@/lib/telemetry';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { HowToPlayButton } from '@/ui/kit/HelpSheet';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { tintStyle } from '@/ui/kit/tints';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Skeleton } from '@/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { modeInfo } from '../modes/registry';
import { describeTimeControl } from '../modes/shared/timeControl';
import { ChallengeCard } from '../play/ChallengeCard';
import { LiveGames } from '../play/LiveGames';
import { memberStatus } from '../play/people';
import { RoomGate } from '../play/RoomGate';
import { parseRoomCode } from '../play/search';
import { configFor, currentSetup, useSetup } from '../play/setupStore';
import { TableList } from '../play/TableList';
import { RoomError } from '../room/RoomError';
import { useRoom } from '../room/RoomProvider';
import { useWebRoom } from '../room/store';
import { useOpenSession } from '../session/openSession';
import { CustomSheet } from './CustomSheet';
import { SWITCH_COPY, VARIANT_COPY } from './copy';
import { mutatorsLabel } from './labels';
import { PickArt } from './PickArt';
import {
  CHAOS_PICKS,
  type ChaosPick,
  type DuelPreset,
  duelConfigFor,
  heroLabel,
  isDuelPick,
  PICK_LABELS,
  queueSetupFor,
  sameQueueSetup,
} from './presets';

const isChaos = (s: { mode: string }) => s.mode === 'chaos' || s.mode === 'chaosffa';
const EMPTY_LOBBY: LobbySection = { challenges: [], tables: [], live: [] };

/** /chaos: experimental games. Duels with mutators, a free-for-all table and a winner-stays line. */
export function ChaosPage({ roomCode }: { roomCode?: string }) {
  const { ref, snapshot, status } = useRoom();
  const open = useWebRoom((s) => s.open);
  const navigate = useNavigate({ from: '/chaos' });
  // Invite links carry the room, like /play's; once in a room on the website, keep its code in the address.
  useEffect(() => {
    const code = roomCode ? parseRoomCode(roomCode) : null;
    if (code && !isDiscord) open(code);
  }, [roomCode, open]);
  const webCode = ref?.kind === 'web' ? ref.code : null;
  useEffect(() => {
    if (webCode) void navigate({ search: (s) => ({ ...s, room: webCode }), replace: true });
  }, [webCode, navigate]);
  if (!ref) return <RoomGate />;
  if (!snapshot) return status === 'error' ? <RoomError className="mt-10" /> : <Skeleton className="mt-4 h-96" />;
  return (
    <ChaosLobby
      room={ref}
      lobby={snapshot.sections.lobby ?? EMPTY_LOBBY}
      queue={snapshot.sections.chaosQueue ?? null}
      members={snapshot.members}
    />
  );
}

/** The rules a duel tile plays, for the "?" beside the big button. */
function pickHint(pick: DuelPreset | 'custom', custom: ChaosConfig): string {
  switch (pick) {
    case 'surprise':
      return 'Secret rules, rolled when the game starts. Could be anything!';
    case 'atomic':
    case 'crazyhouse':
      return VARIANT_COPY[pick].text;
    case 'guests':
    case 'fog':
    case 'draft':
      return SWITCH_COPY[pick].text;
    case 'custom': {
      const m = custom.mutators;
      if (m === 'roll') return 'Secret rules, rolled when the game starts.';
      return [
        VARIANT_COPY[m.variant].text,
        ...(['guests', 'fog', 'draft'] as const).filter((k) => m[k]).map((k) => SWITCH_COPY[k].text),
      ].join(' ');
    }
  }
}

function ChaosLobby({
  room,
  lobby,
  queue,
  members,
}: {
  room: RoomRef;
  lobby: LobbySection;
  queue: ChaosQueueView | null;
  members: PublicUser[];
}) {
  const me = useUser();
  const incoming = lobby.challenges.filter((c) => isChaos(c.setup) && c.from.id !== me.id && (c.to === null || c.to.id === me.id));
  const outgoing = lobby.challenges.filter((c) => isChaos(c.setup) && c.from.id === me.id);
  const [pick, setPick] = useState<ChaosPick>(queue?.line.some((u) => u.id === me.id) ? 'stays' : 'surprise');
  const [sheet, setSheet] = useState<'duel' | 'ffa' | null>(null);

  const tiles = (
    <MotionConfig reducedMotion="user">
      <ToggleGroup
        type="single"
        aria-label="What to play"
        value={pick}
        onValueChange={(value) => {
          // Custom always opens its sheet, even when it's already picked (Radix sends '' then).
          if (value === 'custom' || (value === '' && pick === 'custom')) return setSheet('duel');
          const next = CHAOS_PICKS.find((p) => p === value);
          if (next) setPick(next);
        }}
        className="grid grid-cols-3 gap-x-2.5 gap-y-3 sm:gap-x-3 sm:gap-y-4"
      >
        {CHAOS_PICKS.map((p) => (
          <ToggleGroupItem
            key={p}
            value={p}
            className="min-h-24 min-w-0 flex-col gap-1.5 px-1 pt-2.5 pb-2 text-[11px] min-[400px]:text-xs sm:text-sm [&_svg]:size-full"
          >
            <PickArt pick={p} />
            <span className="max-w-full truncate">{PICK_LABELS[p]}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </MotionConfig>
  );

  return (
    <div className="flex flex-col gap-4 pt-1 pb-4" style={tintStyle('mint')}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="arcade-title text-3xl sm:text-[40px] sm:leading-none">Chaos</h1>
        <span className="flex items-center gap-1">
          <Chip tint="mint">
            <FlaskConicalIcon aria-hidden /> Beta
          </Chip>
          <InfoHint title="Beta">New rules we are trying out. Things may change. Tell us what is fun!</InfoHint>
        </span>
        <HowToPlayButton
          title="How Chaos works"
          illustration="dizzyFace"
          {...modeInfo('chaos').howTo}
          firstTimeKey="mode:chaos"
          className="ml-auto"
        />
      </header>
      {incoming.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <h2 className="arcade-label text-sm text-star">Up for some chaos?</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {incoming.map((c) => (
              <ChallengeCard key={c.id} challenge={c} direction="incoming" />
            ))}
          </div>
        </section>
      )}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start [&>*]:min-w-0">
        <div className="flex flex-col gap-y-5">
          {isDuelPick(pick) && (
            <DuelPanel
              pick={pick}
              room={room}
              lobby={lobby}
              tiles={tiles}
              members={members.filter((m) => m.id !== me.id)}
              outgoing={outgoing.flatMap((c) => (c.to ? [c.to.id] : []))}
            />
          )}
          {pick === 'ffa' && <FfaPanel room={room} tables={lobby.tables.filter(isChaos)} tiles={tiles} onRules={() => setSheet('ffa')} />}
          {pick === 'stays' && <WinnerStaysPanel room={room} queue={queue} tiles={tiles} />}
        </div>
        <div className="flex flex-col gap-4">
          {outgoing.length > 0 && (
            <Panel className="flex flex-col gap-2.5 p-4">
              <h2 className="arcade-label text-sm text-accent">Your challenges</h2>
              {outgoing.map((c) => (
                <ChallengeCard key={c.id} challenge={c} direction="outgoing" />
              ))}
            </Panel>
          )}
          <LiveGames games={lobby.live.filter(isChaos)} />
        </div>
      </div>
      <CustomSheet
        open={sheet !== null}
        onOpenChange={(open) => !open && setSheet(null)}
        format={sheet ?? 'duel'}
        onDone={() => {
          if (sheet === 'duel') setPick('custom');
          setSheet(null);
        }}
      />
    </div>
  );
}

/** The one big button, with what it plays underneath and a "?" for the rules. */
function Hero({
  icon,
  label,
  caption,
  hint,
  onClick,
  disabled,
  variant = 'primary',
}: {
  icon: ReactNode;
  label: string;
  caption: string;
  hint: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary';
}) {
  return (
    <div className="flex flex-col items-center gap-y-3">
      <Button size="lg" variant={variant} disabled={disabled} onClick={onClick} className="h-16 w-full text-2xl [&_svg]:size-7">
        {icon} {label}
      </Button>
      <span className="flex max-w-full items-center gap-1.5 text-sm font-bold text-muted-foreground">
        <span className="truncate">{caption}</span>
        <InfoHint title={label} label="What are the rules?" side="bottom">
          {hint}
        </InfoHint>
      </span>
    </div>
  );
}

function Section({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <Panel className={cn('flex flex-col gap-y-4 p-4', className)}>
      <h2 className="arcade-label text-sm text-accent">{title}</h2>
      {children}
    </Panel>
  );
}

/** A duel: open it to the room with the big button, or challenge one friend. */
function DuelPanel({
  pick,
  room,
  lobby,
  tiles,
  members,
  outgoing,
}: {
  pick: DuelPreset | 'custom';
  room: RoomRef;
  lobby: LobbySection;
  tiles: ReactNode;
  members: PublicUser[];
  outgoing: string[];
}) {
  const trpc = useTRPC();
  const custom = configFor(
    useSetup((s) => s.configs),
    'chaos',
  );
  const config = duelConfigFor(pick, custom);
  const setup = { mode: 'chaos', config } as const;
  const challenge = useMutation(
    trpc.lobby.challenge.mutationOptions({
      onSuccess: (c) => {
        playSound('click');
        track('challenge', { action: 'sent', mode: c.setup.mode });
        toast.success(c.to ? `Challenge sent to ${c.to.name}` : 'Challenge is up! Anyone here can take it.');
      },
      onError: (err) => toast.error(errorMessage(err)),
    }),
  );
  return (
    <>
      <Hero
        icon={pick === 'custom' ? <SlidersHorizontalIcon /> : <DicesIcon />}
        label={heroLabel(pick, false)}
        caption={`${mutatorsLabel(config.mutators)} · ${describeTimeControl(config.timeControl)} · anyone here`}
        hint={pickHint(pick, custom)}
        disabled={challenge.isPending}
        onClick={() => challenge.mutate({ room, to: null, setup })}
      />
      {tiles}
      <Section title="Challenge a friend">
        {members.length === 0 && <p className="text-sm font-semibold text-muted-foreground">Nobody else here yet. Invite a friend!</p>}
        <ul className="flex flex-col gap-y-3">
          {members.map((m) => {
            const status = memberStatus(m.id, lobby.live, lobby.tables);
            const sent = outgoing.includes(m.id);
            return (
              <li key={m.id} className="flex min-w-0 items-center gap-3">
                <UserAvatar user={m} size="md" connection="online" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-bold">{m.name}</span>
                  <span className="truncate text-xs font-bold text-muted-foreground">
                    {status.kind === 'free' ? 'Free' : `${status.kind === 'playing' ? 'In' : 'At a'} ${modeInfo(status.mode).label}`}
                  </span>
                </span>
                {status.kind === 'free' && (
                  <Button
                    size="sm"
                    variant={sent ? 'secondary' : 'primary'}
                    disabled={sent || challenge.isPending}
                    aria-label={sent ? `Challenge sent to ${m.name}` : `Challenge ${m.name}`}
                    onClick={() => challenge.mutate({ room, to: m.id, setup })}
                  >
                    {sent && <CheckIcon />}
                    {sent ? 'Sent' : 'Challenge'}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </Section>
    </>
  );
}

/** Free-for-all: open a table for 3 or 4, or join one. */
function FfaPanel({ room, tables, tiles, onRules }: { room: RoomRef; tables: SessionSummary[]; tiles: ReactNode; onRules: () => void }) {
  const trpc = useTRPC();
  const openSession = useOpenSession();
  const ffa = configFor(
    useSetup((s) => s.configs),
    'chaosffa',
  );
  const table = useMutation(
    trpc.sessions.create.mutationOptions({
      onSuccess: ({ id }) => {
        track('table', { action: 'opened', mode: 'chaosffa' });
        openSession(id);
      },
      onError: (err) => toast.error(errorMessage(err)),
    }),
  );
  return (
    <>
      <Hero
        icon={<PlusIcon />}
        label={heroLabel('ffa', false)}
        caption={`${mutatorsLabel(ffa.mutators)} · 3 or 4 players`}
        hint={`${modeInfo('chaosffa').howTo.intro} Each move has 30 seconds.`}
        disabled={table.isPending}
        onClick={() => table.mutate({ room, setup: currentSetup('chaosffa') })}
      />
      <Button variant="quiet" size="sm" className="self-center" onClick={onRules}>
        <SlidersHorizontalIcon /> Change rules
      </Button>
      {tiles}
      <TableList tables={tables} />
    </>
  );
}

/** Winner stays: a line for duels. The winner stays on, the loser goes to the back. */
function WinnerStaysPanel({ room, queue, tiles }: { room: RoomRef; queue: ChaosQueueView | null; tiles: ReactNode }) {
  const me = useUser();
  const trpc = useTRPC();
  const custom = configFor(
    useSetup((s) => s.configs),
    'chaos',
  );
  const onError = (err: unknown) => toast.error(errorMessage(err));
  const join = useMutation(trpc.chaos.join.mutationOptions({ onSuccess: () => playSound('click'), onError }));
  const leave = useMutation(trpc.chaos.leave.mutationOptions({ onError }));
  const setup = useMutation(trpc.chaos.setup.mutationOptions({ onSuccess: () => toast.success('New rules for the next duels'), onError }));
  const inLine = queue?.line.some((u) => u.id === me.id) ?? false;
  const playing = queue?.game?.players ?? [];
  const seconds = useSecondsUntil(queue?.next?.startsAt ?? null);
  const rules = queue?.setup ?? queueSetupFor(custom);
  const mine = queueSetupFor(custom, true);
  const names = (players: PublicUser[]) => players.map((p) => (p.id === me.id ? 'you' : p.name)).join(' vs ');

  return (
    <>
      <Hero
        icon={inLine ? <DoorOpenIcon /> : <UsersIcon />}
        label={heroLabel('stays', inLine)}
        variant={inLine ? 'secondary' : 'primary'}
        caption={`${mutatorsLabel(rules.mutators)} · ${describeTimeControl(rules.timeControl)}`}
        hint="Everyone gets in line. The first two play, the winner stays on and the loser goes to the back."
        disabled={join.isPending || leave.isPending}
        onClick={() => (inLine ? leave.mutate({ room }) : join.mutate({ room, setup: queueSetupFor(custom) }))}
      />
      {inLine && queue && !sameQueueSetup(queue.setup, mine) && (
        <Button
          variant="quiet"
          size="sm"
          className="self-center"
          disabled={setup.isPending}
          onClick={() => setup.mutate({ room, setup: mine })}
        >
          <SlidersHorizontalIcon /> Use my Custom rules
        </Button>
      )}
      {tiles}
      <Section title="The line">
        {queue?.streak && queue.streak.wins > 0 && (
          <Chip tint="star" className="self-start">
            <CrownIcon aria-hidden /> {queue.streak.user.name}: {queue.streak.wins} {queue.streak.wins === 1 ? 'win' : 'wins'} in a row
          </Chip>
        )}
        {queue?.game && (
          <div className="flex items-center gap-3 rounded-[14px] border-3 border-ink bg-muted p-3">
            <span className="arcade-label flex-1 truncate text-sm">Now: {names(queue.game.players)}</span>
            <Button asChild size="sm" variant={playing.some((p) => p.id === me.id) ? 'primary' : 'accent'}>
              <Link to="/s/$id" params={{ id: queue.game.sessionId }}>
                <EyeIcon /> {playing.some((p) => p.id === me.id) ? 'Back in' : 'Watch'}
              </Link>
            </Button>
          </div>
        )}
        {queue?.next && (
          <p className="arcade-label text-sm text-star">
            Next: {names(queue.next.players)} in {seconds}s
          </p>
        )}
        {queue?.notice && <p className="text-sm font-semibold text-warning">{queue.notice}</p>}
        <ol aria-label="The line" className="flex flex-col gap-y-2.5">
          {(queue?.line ?? []).map((user, i) => (
            <li key={user.id} className="flex min-w-0 items-center gap-3">
              <span className="arcade-label w-5 shrink-0 text-right text-sm text-muted-foreground">{i + 1}</span>
              <UserAvatar user={user} size="sm" />
              <span className="min-w-0 flex-1 truncate font-bold">{user.id === me.id ? `${user.name} (you)` : user.name}</span>
              {playing.some((p) => p.id === user.id) && <Chip tint="pink">Playing</Chip>}
            </li>
          ))}
          {!queue?.line.length && <li className="text-sm font-semibold text-muted-foreground">Nobody in line yet. Be the first!</li>}
        </ol>
      </Section>
    </>
  );
}

/** Whole seconds until `at` (this device's clock), ticking; 0 once passed. */
function useSecondsUntil(at: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (at === null) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [at]);
  return at === null ? 0 : Math.max(0, Math.ceil((at - now) / 1000));
}
