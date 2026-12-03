import type { ChallengeView, LobbySection, ModeId, PublicUser, RoomRef } from '@chessdc/shared';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { CheckIcon, CopyIcon, DoorOpenIcon, LinkIcon, SwordsIcon, UserPlusIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { isDiscord, loadDiscordSdk } from '@/lib/discord';
import { playSound } from '@/lib/sound';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { TipBanner } from '@/ui/kit/HelpSheet';
import { Illustration } from '@/ui/kit/Illustration';
import { InfoHint } from '@/ui/kit/InfoHint';
import { SectionHeader } from '@/ui/kit/SectionHeader';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Skeleton } from '@/ui/skeleton';
import { Tip } from '@/ui/tooltip';
import { modeInfo } from '../modes/registry';
import { RoomError } from '../room/RoomError';
import { useRoom } from '../room/RoomProvider';
import { useWebRoom } from '../room/store';
import { ChallengeCard } from './ChallengeCard';
import { LiveGames } from './LiveGames';
import { NewGamePanel } from './NewGamePanel';
import { inviteLink } from './search';
import { currentSetup } from './setupStore';
import { TableList } from './TableList';

/** The room lobby: who's here, challenges, tables and games to watch. */
export function Lobby({ room, mode }: { room: RoomRef; mode: ModeId }) {
  const { snapshot, status } = useRoom();
  const me = useUser();
  useRoomInUrl(room);

  if (!snapshot) return status === 'error' ? <RoomError className="mt-10" /> : <LobbySkeleton />;
  const lobby: LobbySection = snapshot.sections.lobby ?? { challenges: [], tables: [], live: [] };
  const incoming = lobby.challenges.filter((c) => c.from.id !== me.id && (c.to === null || c.to.id === me.id));
  const outgoing = lobby.challenges.filter((c) => c.from.id === me.id);

  return (
    <div className="flex flex-col gap-6 pt-2">
      <RoomHeader room={room} />
      <TipBanner id="lobby-first-visit" illustration="crossedSwords">
        Pick a game below, then tap Play on a friend or open a challenge for anyone here.
      </TipBanner>
      <PeopleHere members={snapshot.members} outgoing={outgoing} room={room} mode={mode} />
      <AnimatePresence>
        {incoming.length > 0 && (
          <motion.section
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex flex-col gap-3"
          >
            <SectionHeader title="Up for a game?" illustration="raisedHand" />
            <div className="grid gap-3 sm:grid-cols-2">
              {incoming.map((c) => (
                <ChallengeCard key={c.id} challenge={c} direction="incoming" />
              ))}
            </div>
          </motion.section>
        )}
      </AnimatePresence>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <NewGamePanel room={room} mode={mode} />
        <div className="flex flex-col gap-6">
          {outgoing.length > 0 && (
            <section className="flex flex-col gap-3">
              <SectionHeader title="Your challenges" illustration="hourglass" />
              {outgoing.map((c) => (
                <ChallengeCard key={c.id} challenge={c} direction="outgoing" />
              ))}
            </section>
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
      <Skeleton className="h-14" />
      <Skeleton className="h-32" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-80" />
        <Skeleton className="h-80" />
      </div>
    </div>
  );
}

function RoomHeader({ room }: { room: RoomRef }) {
  const leave = useWebRoom((s) => s.leave);
  const navigate = useNavigate();

  async function copyInvite(code: string) {
    await navigator.clipboard.writeText(inviteLink(location.origin, code));
    toast.success('Invite link copied!');
  }

  return (
    <header className="flex flex-wrap items-center gap-3">
      <Illustration name="crossedSwords" className="size-12 animate-float" />
      <h1 className="font-display text-3xl font-semibold">Lobby</h1>
      <span className="ml-auto flex items-center gap-2">
        {room.kind === 'web' ? (
          <>
            <Tip label="Copy invite link">
              <button
                type="button"
                aria-label={`Copy invite link for room ${room.code}`}
                onClick={() => void copyInvite(room.code)}
                className="press-3d inline-flex h-10 items-center gap-2 rounded-2xl bg-secondary px-3 font-display font-semibold tracking-widest text-secondary-foreground outline-none [--press-depth:3px] [--press-edge:var(--secondary-edge)] focus-visible:ring-4 focus-visible:ring-ring/60"
              >
                <LinkIcon className="size-4 text-candy-sky" /> {room.code} <CopyIcon className="size-4 opacity-60" />
              </button>
            </Tip>
            <InfoHint title="Your room" side="bottom">
              Everyone with this code plays in the same lobby. Tap the code to copy an invite link and send it to friends.
            </InfoHint>
            <Tip label="Leave room">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Leave room"
                onClick={() => {
                  leave();
                  void navigate({ to: '/play', search: {} });
                }}
              >
                <DoorOpenIcon />
              </Button>
            </Tip>
          </>
        ) : (
          isDiscord && (
            <Button variant="discord" size="sm" onClick={() => void loadDiscordSdk().then((sdk) => sdk.commands.openInviteDialog())}>
              <UserPlusIcon /> Invite
            </Button>
          )
        )}
      </span>
    </header>
  );
}

/** Big avatars of everyone here; tap a friend to challenge them with the current setup. */
function PeopleHere({ members, outgoing, room, mode }: { members: PublicUser[]; outgoing: ChallengeView[]; room: RoomRef; mode: ModeId }) {
  const me = useUser();
  const trpc = useTRPC();
  const canChallenge = modeInfo(mode).start === 'challenge';
  const challenge = useMutation(
    trpc.lobby.challenge.mutationOptions({
      onSuccess: (c) => {
        playSound('click');
        toast.success(`Challenge sent to ${c.to?.name ?? 'the room'}`);
      },
      onError: (err) => toast.error(errorMessage(err)),
    }),
  );
  const others = members.filter((m) => m.id !== me.id);
  const sentTo = new Set(outgoing.flatMap((c) => (c.to ? [c.to.id] : [])));
  const ordered = [me, ...others];

  return (
    <section className="flex flex-col gap-3">
      <SectionHeader
        title={others.length === 0 ? 'Just you so far' : `${members.length} here`}
        illustration="people"
        action={
          canChallenge && others.length > 0 ? (
            <InfoHint title="Challenge a friend" side="left">
              Tap Play under a friend to send them a game with the settings below. They get a pop-up to accept.
            </InfoHint>
          ) : undefined
        }
      />
      <div className="flex gap-3 overflow-x-auto pb-2 [scrollbar-width:none]">
        {ordered.map((m, i) => {
          const isMe = m.id === me.id;
          const sent = sentTo.has(m.id);
          return (
            <motion.div
              key={m.id}
              initial={{ scale: 0.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 400, damping: 20, delay: i * 0.04 }}
              className="flex w-24 shrink-0 flex-col items-center gap-1.5"
            >
              <UserAvatar user={m} size="xl" connection="online" className={cn(isMe && 'rounded-full ring-4 ring-primary/60')} />
              <span className="w-full truncate text-center font-display font-semibold">{isMe ? 'You' : m.name}</span>
              {!isMe && canChallenge && (
                <Button
                  size="sm"
                  variant={sent ? 'secondary' : 'accent'}
                  disabled={sent || challenge.isPending}
                  aria-label={sent ? `Challenge sent to ${m.name}` : `Challenge ${m.name}`}
                  onClick={() => challenge.mutate({ room, to: m.id, setup: currentSetup(mode) })}
                >
                  {sent ? <CheckIcon /> : <SwordsIcon />}
                  {sent ? 'Sent' : 'Play'}
                </Button>
              )}
            </motion.div>
          );
        })}
        {others.length === 0 && (
          <div className="flex min-w-48 flex-1 items-center gap-3 rounded-3xl border-2 border-dashed border-border px-4 py-3 text-muted-foreground">
            <Illustration name="sleeping" className="size-12" />
            <span className="font-semibold">
              {room.kind === 'web' ? 'Copy the invite link up top and send it to a friend.' : 'Invite friends to the Activity.'}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
