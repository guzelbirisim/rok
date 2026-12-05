import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { ChallengeView, LobbySection, ModeId, PublicUser, RoomRef } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { CheckIcon, CopyIcon, CpuIcon, DoorOpenIcon, GraduationCapIcon, LinkIcon, PlusIcon, TargetIcon, UserPlusIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { isDiscord } from '@/lib/discord';
import { playSound } from '@/lib/sound';
import { track } from '@/lib/telemetry';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { TipBanner } from '@/ui/kit/HelpSheet';
import { HrefLink } from '@/ui/kit/HrefLink';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { TINTS, type Tint, tintStyle } from '@/ui/kit/tints';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Skeleton } from '@/ui/skeleton';
import { Tip } from '@/ui/tooltip';
import { modeInfo } from '../modes/registry';
import { inviteToRoom } from '../room/InviteButton';
import { RoomError } from '../room/RoomError';
import { useRoom } from '../room/RoomProvider';
import { useWebRoom } from '../room/store';
import { ChallengeCard } from './ChallengeCard';
import { LiveGames } from './LiveGames';
import { NewGamePanel, OpenGameButton } from './NewGamePanel';
import { memberStatus } from './people';
import { inviteLink } from './search';
import { currentSetup } from './setupStore';
import { TableList } from './TableList';

/** The room lobby: pick a game, challenge the people here, join tables and watch games. */
export function Lobby({ room, mode }: { room: RoomRef; mode: ModeId }) {
  const { snapshot, status } = useRoom();
  const me = useUser();
  const [setUpAnyway, setSetUpAnyway] = useState(false);
  // Two columns from lg: the main button moves to the top of the side column, so short windows still show it.
  const twoColumns = useMediaQuery('(min-width: 1024px)');
  useRoomInUrl(room);

  if (!snapshot) return status === 'error' ? <RoomError className="mt-10" /> : <LobbySkeleton />;
  const lobby: LobbySection = snapshot.sections.lobby ?? { challenges: [], tables: [], live: [] };
  const incoming = lobby.challenges.filter((c) => c.from.id !== me.id && (c.to === null || c.to.id === me.id));
  const outgoing = lobby.challenges.filter((c) => c.from.id === me.id);
  const others = snapshot.members.filter((m) => m.id !== me.id);
  const nothingGoingOn = incoming.length === 0 && outgoing.length === 0 && lobby.tables.length === 0 && lobby.live.length === 0;

  if (others.length === 0 && nothingGoingOn && !setUpAnyway) {
    return <JustYou room={room} me={me} onSetUp={() => setSetUpAnyway(true)} />;
  }

  return (
    <div className="flex flex-col gap-4 pt-1">
      <LobbyHeader room={room} />
      <TipBanner id="lobby-first-visit" illustration="crossedSwords">
        <Trans>Pick a game below, then tap Challenge next to a friend or open it for anyone here.</Trans>
      </TipBanner>
      <AnimatePresence>
        {incoming.length > 0 && (
          <motion.section
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex flex-col gap-2.5"
          >
            <h2 className="arcade-label text-sm text-star">
              <Trans>Up for a game?</Trans>
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {incoming.map((c) => (
                <ChallengeCard key={c.id} challenge={c} direction="incoming" />
              ))}
            </div>
          </motion.section>
        )}
      </AnimatePresence>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start [&>*]:min-w-0">
        <NewGamePanel room={room} mode={mode} withAction={!twoColumns} />
        <div className="flex flex-col gap-4">
          {twoColumns && <OpenGameButton room={room} mode={mode} />}
          <PeopleHere members={others} outgoing={outgoing} room={room} mode={mode} lobby={lobby} />
          {outgoing.length > 0 && (
            <Panel className="flex flex-col gap-2.5 p-4">
              <h2 className="arcade-label text-sm text-accent">
                <Trans>Your challenges</Trans>
              </h2>
              {outgoing.map((c) => (
                <ChallengeCard key={c.id} challenge={c} direction="outgoing" />
              ))}
            </Panel>
          )}
          <TableList tables={lobby.tables} />
          <LiveGames games={lobby.live} />
        </div>
      </div>
    </div>
  );
}

/** Keeps ?room= in the address bar on the website, so reloading or sharing the page lands in the same room. */
function useRoomInUrl(room: RoomRef) {
  const navigate = useNavigate({ from: '/play' });
  const code = room.kind === 'web' ? room.code : null;
  useEffect(() => {
    if (code) void navigate({ search: (s) => ({ ...s, room: code }), replace: true });
  }, [code, navigate]);
}

function LobbySkeleton() {
  return (
    <div className="flex flex-col gap-6 pt-2">
      <Skeleton className="h-12 w-72" />
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <Skeleton className="h-80" />
        <Skeleton className="h-60" />
      </div>
    </div>
  );
}

/** "Play with friends", and the room: its code to copy and a way out on the website, an Invite button in Discord. */
function LobbyHeader({ room }: { room: RoomRef }) {
  const { t } = useLingui();
  const leave = useWebRoom((s) => s.leave);
  const navigate = useNavigate();
  const code = room.kind === 'web' ? room.code : '';
  return (
    <header className="flex flex-wrap items-center gap-3">
      <h1 className="arcade-title mr-auto text-[clamp(1.5rem,7vw,1.875rem)] sm:text-[40px] sm:leading-none">
        <Trans>Play with friends</Trans>
      </h1>
      {room.kind === 'web' ? (
        <span className="flex items-center gap-2">
          <Tip label={t`Copy invite link`}>
            <Button variant="secondary" size="sm" aria-label={t`Copy invite link for room ${code}`} onClick={() => void inviteToRoom(room)}>
              <LinkIcon className="text-accent" /> <span className="font-display text-sm tracking-widest normal-case">{room.code}</span>
              <CopyIcon className="opacity-60" />
            </Button>
          </Tip>
          <InfoHint title={msg`Your room`} side="bottom">
            <Trans>Everyone with this code plays in the same lobby. Tap the code to copy an invite link and send it to friends.</Trans>
          </InfoHint>
          <Tip label={t`Leave room`}>
            <Button
              variant="quiet"
              size="icon-sm"
              aria-label={t`Leave room`}
              onClick={() => {
                leave();
                void navigate({ to: '/play', search: {} });
              }}
            >
              <DoorOpenIcon />
            </Button>
          </Tip>
        </span>
      ) : (
        isDiscord && (
          <Button variant="secondary" size="sm" onClick={() => void inviteToRoom(room)}>
            <UserPlusIcon /> <Trans>Invite</Trans>
          </Button>
        )
      )}
    </header>
  );
}

/** Everyone else in the room, what they're up to, and a Challenge button with the current setup. */
function PeopleHere({
  members,
  outgoing,
  room,
  mode,
  lobby,
}: {
  members: PublicUser[];
  outgoing: ChallengeView[];
  room: RoomRef;
  mode: ModeId;
  lobby: LobbySection;
}) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const canChallenge = modeInfo(mode).start === 'challenge';
  const challenge = useMutation(
    trpc.lobby.challenge.mutationOptions({
      onSuccess: (c) => {
        playSound('click');
        track('challenge', { action: 'sent', mode: c.setup.mode });
        const name = c.to?.name;
        toast.success(name ? t`Challenge sent to ${name}` : t`Challenge sent to the room`);
      },
      onError: (err) => toast.error(errorMessage(err)),
    }),
  );
  const sentTo = new Set(outgoing.flatMap((c) => (c.to ? [c.to.id] : [])));

  return (
    <Panel className="flex flex-col gap-3 p-4">
      <h2 className="arcade-label flex items-center gap-1.5 text-sm text-accent">
        {room.kind === 'discord' ? <Trans>Here now</Trans> : <Trans>In this room</Trans>}
        {(room.kind === 'discord' || (canChallenge && members.length > 0)) && (
          <InfoHint title={room.kind === 'discord' ? msg`Here now` : msg`Challenge a friend`} side="left">
            {room.kind === 'discord' && <Trans>The people who have Rok open in this channel, voice or text.</Trans>}{' '}
            {canChallenge && members.length > 0 && (
              <Trans>Tap Challenge next to a friend to send them a game with your settings. They get a pop-up to accept.</Trans>
            )}
          </InfoHint>
        )}
      </h2>
      {members.length === 0 && (
        <p className="text-sm font-semibold text-muted-foreground">
          <Trans>Nobody else yet. Invite a friend!</Trans>
        </p>
      )}
      <ul className="flex flex-col gap-2.5">
        {members.map((m, i) => {
          const status = memberStatus(m.id, lobby.live, lobby.tables);
          const sent = sentTo.has(m.id);
          const statusMode = status.kind === 'free' ? '' : t(modeInfo(status.mode).label);
          const name = m.name;
          return (
            <motion.li
              key={m.id}
              initial={{ x: 12, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              transition={{ delay: i * 0.04 }}
              className="flex min-w-0 items-center gap-3"
            >
              <UserAvatar user={m} size="md" connection="online" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-bold">{m.name}</span>
                <span className="truncate text-xs font-bold text-muted-foreground">
                  {status.kind === 'free' ? t`Free` : status.kind === 'playing' ? t`In ${statusMode}` : t`At a ${statusMode} table`}
                </span>
              </span>
              {canChallenge && status.kind === 'free' && (
                <Button
                  size="sm"
                  variant={sent ? 'secondary' : 'primary'}
                  disabled={sent || challenge.isPending}
                  aria-label={sent ? t`Challenge sent to ${name}` : t`Challenge ${name}`}
                  onClick={() => challenge.mutate({ room, to: m.id, setup: currentSetup(mode) })}
                >
                  {sent && <CheckIcon />}
                  {sent ? <Trans>Sent</Trans> : <Trans>Challenge</Trans>}
                </Button>
              )}
            </motion.li>
          );
        })}
      </ul>
    </Panel>
  );
}

const EMPTY_SEATS: Tint[] = ['sky', 'yellow', 'pink'];

/** Nobody else is here: invite someone, or play something solo meanwhile. */
function JustYou({ room, me, onSetUp }: { room: RoomRef; me: PublicUser; onSetUp: () => void }) {
  const { t } = useLingui();
  const web = room.kind === 'web';
  const share = web && typeof navigator.share === 'function';
  const invite = () => {
    if (share && web)
      void navigator.share({ title: t`Play chess on Rok`, url: inviteLink(location.origin, room.code) }).catch(() => undefined);
    else void inviteToRoom(room);
  };
  return (
    <div className="grid min-h-[calc(100dvh-var(--shell-top)-var(--shell-bottom)-1rem)] grid-cols-[minmax(0,1fr)] items-center gap-8 py-4 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-12">
      <section className="flex flex-col items-start gap-5">
        <div className="flex items-center gap-3" aria-hidden>
          <UserAvatar user={me} size="lg" className="rounded-[14px]" />
          {EMPTY_SEATS.map((tint) => (
            <span
              key={tint}
              style={tintStyle(tint)}
              className="grid size-14 place-items-center rounded-[14px] border-3 border-dashed border-(--tint) text-(--tint)"
            >
              <PlusIcon className="size-5" strokeWidth={2.5} />
            </span>
          ))}
        </div>
        <h1 className="arcade-title text-4xl leading-none sm:text-5xl">
          <Trans>Just you in here</Trans>
        </h1>
        <p className="max-w-md font-semibold text-muted-foreground">
          {web ? (
            <Trans>Friend games need someone else in this room. Invite a friend, or play while you wait.</Trans>
          ) : (
            <Trans>Friend games need someone else with Rok open in this channel. Invite a friend, or play while you wait.</Trans>
          )}
        </p>
        <div className="flex flex-wrap gap-x-3 gap-y-4">
          {(isDiscord || share) && (
            <Button size="lg" onClick={invite} className="h-auto min-h-14 max-w-full whitespace-normal py-2">
              <UserPlusIcon /> <Trans>Invite friends</Trans>
            </Button>
          )}
          {web && (
            <Button
              size="lg"
              variant={share ? 'secondary' : 'primary'}
              onClick={() => void inviteToRoom(room)}
              className="h-auto min-h-14 max-w-full whitespace-normal py-2"
            >
              <LinkIcon /> <Trans>Copy invite link</Trans>
            </Button>
          )}
        </div>
        <Button variant="quiet" size="sm" onClick={onSetUp}>
          <Trans>Set up a game anyway</Trans>
        </Button>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="arcade-label text-sm text-accent">
          <Trans>Play solo</Trans>
        </h2>
        <SoloLink href="/daily" icon={<TargetIcon />} tint="green" title={t`Today's quest`} text={t`One position for the whole server`} />
        <SoloLink href="/computer" icon={<CpuIcon />} tint="blue" title={t`Play a bot`} text={t`8 levels, from First steps to Master`} />
        <SoloLink href="/learn" icon={<GraduationCapIcon />} tint="sky" title={t`Learn`} text={t`Short lessons, one idea at a time`} />
      </section>
    </div>
  );
}

function SoloLink({ href, icon, tint, title, text }: { href: string; icon: ReactNode; tint: Tint; title: string; text: string }) {
  return (
    <HrefLink
      href={href}
      className="arcade-panel press-3d flex items-center gap-4 p-4 outline-none [--press-edge:var(--ink)] focus-visible:ring-4 focus-visible:ring-ring/60"
    >
      <span
        style={{ background: TINTS[tint] }}
        className="grid size-12 shrink-0 place-items-center rounded-[14px] border-3 border-ink text-ink [&_svg]:size-6"
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="arcade-label text-base">{title}</span>
        <span className="truncate text-xs font-bold text-muted-foreground">{text}</span>
      </span>
    </HrefLink>
  );
}
