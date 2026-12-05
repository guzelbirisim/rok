import type { ChaosQueueSetup, ChaosQueueView, LobbySection, PublicUser, RoomRef, SessionSummary } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { CheckIcon, CrownIcon, DoorOpenIcon, EyeIcon, FlaskConicalIcon, MegaphoneIcon, PlusIcon, UsersIcon } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { GuestPieceArt } from '@/boards/ChaosBoardPieces';
import { isDiscord } from '@/lib/discord';
import { playSound } from '@/lib/sound';
import { track } from '@/lib/telemetry';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { HowToPlayButton, TipBanner } from '@/ui/kit/HelpSheet';
import { InfoHint, Term } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { tintStyle } from '@/ui/kit/tints';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Skeleton } from '@/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/ui/tabs';
import { ChaosSetup } from '../modes/chaos/ChaosSetup';
import { ChaosFfaSetup } from '../modes/chaosffa/ChaosFfaSetup';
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
import { GUEST_COPY, type GuestKind } from './copy';
import { mutatorsLabel } from './labels';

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
  const [tab, setTab] = useState(queue ? 'stays' : 'duel');

  return (
    <div className="flex flex-col gap-4 pt-1 pb-4" style={tintStyle('mint')}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="arcade-title text-3xl sm:text-[40px] sm:leading-none">Chaos</h1>
        <Chip tint="mint">
          <FlaskConicalIcon aria-hidden /> Experimental
        </Chip>
        <InfoHint title="Experimental">Strange new rules we are trying out. Things may change or break. Tell us what is fun!</InfoHint>
        <HowToPlayButton
          title="How Chaos works"
          illustration="dizzyFace"
          {...modeInfo('chaos').howTo}
          firstTimeKey="mode:chaos"
          className="ml-auto"
        />
      </header>
      <TipBanner id="chaos-first-visit" illustration="dizzyFace">
        Pick some rules, or roll the dice, then challenge a friend. Tap a rule to see what it does.
      </TipBanner>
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
        <Tabs value={tab} onValueChange={setTab} className="flex flex-col gap-4">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="duel">Duel</TabsTrigger>
            <TabsTrigger value="ffa">Free-for-all</TabsTrigger>
            <TabsTrigger value="stays">Winner stays</TabsTrigger>
          </TabsList>
          <TabsContent value="duel" className="flex flex-col gap-4">
            <DuelPanel
              room={room}
              lobby={lobby}
              members={members.filter((m) => m.id !== me.id)}
              outgoing={outgoing.flatMap((c) => (c.to ? [c.to.id] : []))}
            />
          </TabsContent>
          <TabsContent value="ffa" className="flex flex-col gap-4">
            <FfaPanel room={room} tables={lobby.tables.filter(isChaos)} />
          </TabsContent>
          <TabsContent value="stays" className="flex flex-col gap-4">
            <WinnerStaysPanel room={room} queue={queue} />
          </TabsContent>
        </Tabs>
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
          <GuestsPanel />
        </div>
      </div>
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <Panel className="flex flex-col gap-y-4 p-4">
      <h2 className="arcade-label flex items-center gap-1.5 text-sm text-accent">
        {title}
        {hint}
      </h2>
      {children}
    </Panel>
  );
}

/** Duel: pick or roll the rules, then challenge a friend or open it to the room. */
function DuelPanel({ room, lobby, members, outgoing }: { room: RoomRef; lobby: LobbySection; members: PublicUser[]; outgoing: string[] }) {
  const trpc = useTRPC();
  const { configs, setConfig } = useSetup();
  const onError = (err: unknown) => toast.error(errorMessage(err));
  const challenge = useMutation(
    trpc.lobby.challenge.mutationOptions({
      onSuccess: (c) => {
        playSound('click');
        track('challenge', { action: 'sent', mode: c.setup.mode });
        toast.success(c.to ? `Challenge sent to ${c.to.name}` : 'Challenge is up! Anyone here can take it.');
      },
      onError,
    }),
  );
  return (
    <>
      <Section title="Duel rules">
        <ChaosSetup value={configFor(configs, 'chaos')} onChange={(config) => setConfig('chaos', config)} />
      </Section>
      <div className="flex flex-col gap-y-3">
        <Button size="lg" disabled={challenge.isPending} onClick={() => challenge.mutate({ room, to: null, setup: currentSetup('chaos') })}>
          <MegaphoneIcon /> Open challenge
        </Button>
        <span className="text-center text-sm font-semibold text-muted-foreground">
          Anyone here can take it, or challenge a friend below
        </span>
      </div>
      <Section title="In this room">
        {members.length === 0 && <p className="text-sm font-semibold text-muted-foreground">Nobody else yet. Invite a friend!</p>}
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
                    onClick={() => challenge.mutate({ room, to: m.id, setup: currentSetup('chaos') })}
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
function FfaPanel({ room, tables }: { room: RoomRef; tables: SessionSummary[] }) {
  const trpc = useTRPC();
  const openSession = useOpenSession();
  const { configs, setConfig } = useSetup();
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
      <Section
        title="Free-for-all rules"
        hint={
          <InfoHint title="Free-for-all" side="bottom">
            {modeInfo('chaosffa').howTo.intro} Each move has 30 seconds.
          </InfoHint>
        }
      >
        <ChaosFfaSetup value={configFor(configs, 'chaosffa')} onChange={(config) => setConfig('chaosffa', config)} />
      </Section>
      <div className="flex flex-col gap-y-3">
        <Button size="lg" disabled={table.isPending} onClick={() => table.mutate({ room, setup: currentSetup('chaosffa') })}>
          <PlusIcon /> Open table
        </Button>
        <span className="text-center text-sm font-semibold text-muted-foreground">3 or 4 friends sit down, then you start</span>
      </div>
      <TableList tables={tables} />
    </>
  );
}

/** Winner stays: a line for duels. The winner stays on, the loser goes to the back. */
function WinnerStaysPanel({ room, queue }: { room: RoomRef; queue: ChaosQueueView | null }) {
  const me = useUser();
  const trpc = useTRPC();
  const { configs } = useSetup();
  const duel = configFor(configs, 'chaos');
  const mySetup: ChaosQueueSetup = { mutators: duel.mutators, timeControl: duel.timeControl };
  const onError = (err: unknown) => toast.error(errorMessage(err));
  const join = useMutation(trpc.chaos.join.mutationOptions({ onSuccess: () => playSound('click'), onError }));
  const leave = useMutation(trpc.chaos.leave.mutationOptions({ onError }));
  const setup = useMutation(trpc.chaos.setup.mutationOptions({ onSuccess: () => toast.success('New rules for the next duels'), onError }));
  const inLine = queue?.line.some((u) => u.id === me.id) ?? false;
  const playing = queue?.game?.players ?? [];
  const seconds = useSecondsUntil(queue?.next?.startsAt ?? null);
  const rules = (s: ChaosQueueSetup) => `${mutatorsLabel(s.mutators)} · ${describeTimeControl(s.timeControl)}`;

  return (
    <Section
      title="Winner stays"
      hint={
        <InfoHint title="Winner stays" side="bottom">
          Everyone gets in line. The first two play a duel while the rest watch. The winner stays on, the loser goes to the back of the
          line, and the next person steps up. Great for 3 or more friends.
        </InfoHint>
      }
    >
      <p className="text-sm font-semibold text-muted-foreground">
        Rules: <span className="text-foreground">{queue ? rules(queue.setup) : `${rules(mySetup)} (from your Duel rules)`}</span>
      </p>
      {queue?.streak && queue.streak.wins > 0 && (
        <Chip tint="star" className="self-start">
          <CrownIcon aria-hidden /> {queue.streak.user.name}: {queue.streak.wins} {queue.streak.wins === 1 ? 'win' : 'wins'} in a row
        </Chip>
      )}
      {queue?.game && (
        <div className="flex items-center gap-3 rounded-[14px] border-3 border-ink bg-muted p-3">
          <span className="arcade-label flex-1 truncate text-sm">
            Now: {queue.game.players.map((p) => (p.id === me.id ? 'you' : p.name)).join(' vs ')}
          </span>
          <Button asChild size="sm" variant={queue.game.players.some((p) => p.id === me.id) ? 'primary' : 'accent'}>
            <Link to="/s/$id" params={{ id: queue.game.sessionId }}>
              <EyeIcon /> {queue.game.players.some((p) => p.id === me.id) ? 'Back in' : 'Watch'}
            </Link>
          </Button>
        </div>
      )}
      {queue?.next && (
        <p className="arcade-label text-sm text-star">
          Next: {queue.next.players.map((p) => (p.id === me.id ? 'you' : p.name)).join(' vs ')} in {seconds}s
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
      <div className="flex flex-wrap gap-x-2 gap-y-4">
        {inLine ? (
          <Button variant="secondary" disabled={leave.isPending} onClick={() => leave.mutate({ room })}>
            <DoorOpenIcon /> Leave the line
          </Button>
        ) : (
          <Button size="lg" disabled={join.isPending} onClick={() => join.mutate({ room, setup: mySetup })}>
            <UsersIcon /> Get in line
          </Button>
        )}
        {inLine && queue && rules(queue.setup) !== rules(mySetup) && (
          <Button variant="quiet" disabled={setup.isPending} onClick={() => setup.mutate({ room, setup: mySetup })}>
            Use my Duel rules
          </Button>
        )}
      </div>
    </Section>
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

/** Meet the guests: each guest piece with its art and what it does. */
function GuestsPanel() {
  return (
    <Panel className="flex flex-col gap-3 p-4">
      <h2 className="arcade-label text-sm text-accent">Meet the guests</h2>
      <ul className="flex flex-col gap-y-3">
        {(Object.entries(GUEST_COPY) as [GuestKind, (typeof GUEST_COPY)[GuestKind]][]).map(([kind, guest]) => (
          <li key={kind} className="flex items-center gap-3">
            <span className="grid size-12 shrink-0 place-items-center rounded-[12px] border-3 border-ink bg-[#f1ecff] p-0.5">
              <GuestPieceArt kind={kind} owner="white" />
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="font-bold">
                <Term id={guest.term}>{guest.name}</Term> <span className="text-xs text-muted-foreground">{guest.points} pts</span>
              </span>
              <span className="text-xs font-semibold text-muted-foreground">{guest.text}</span>
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
