import { SignInCard } from '@/app/shell/SignInCard';
import { useDailyTag } from '@/features/daily/useDailyTag';
import { useRoom } from '@/features/room/RoomProvider';
import { useSession } from '@/stores/session';
import { AvatarStack } from '@/ui/kit/AvatarStack';
import { TipBanner } from '@/ui/kit/HelpSheet';
import { Illustration } from '@/ui/kit/Illustration';
import { InfoHint } from '@/ui/kit/InfoHint';
import { ModeTile } from '@/ui/kit/ModeTile';
import { SectionHeader } from '@/ui/kit/SectionHeader';
import { PARTY_MODES, SOLO_MODES } from './modes';

/** Home: greeting, who's here, and big tiles for every way to play. */
export function HomeHub() {
  const status = useSession((s) => s.status);
  const dailyTag = useDailyTag();
  return (
    <div className="flex flex-col gap-6 pt-2">
      {status === 'signedIn' ? <Greeting /> : <SignInCard />}
      <TipBanner id="home-first-visit" illustration="wavingHand">
        New here? Start with Play the computer or today's Daily challenge.
      </TipBanner>
      <ModeTile
        href="/play"
        size="hero"
        title="Play a friend"
        subtitle="Challenge someone to a live game"
        illustration="crossedSwords"
        tint="play"
      />
      <section className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 lg:grid-cols-3">
        {SOLO_MODES.map((m) => (
          <ModeTile key={m.href} {...m} tag={m.href === '/daily' ? dailyTag : m.tag} />
        ))}
      </section>
      <section className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <SectionHeader title="Party modes" illustration="partyPopper" />
          <InfoHint title="Party modes">
            Chess for groups: teams, four players on one board, or a whole channel voting. Pick one, then invite friends from your room.
          </InfoHint>
        </div>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {PARTY_MODES.map((m) => (
            <ModeTile key={m.href} {...m} />
          ))}
        </div>
      </section>
      <ModeTile href="/games" size="sm" title="Your games" subtitle="Replays and reviews, move by move" illustration="books" tint="games" />
    </div>
  );
}

function Greeting() {
  const user = useSession((s) => s.user);
  const { snapshot } = useRoom();
  const others = snapshot?.members.filter((m) => m.id !== user?.id) ?? [];
  return (
    <section className="flex items-center gap-4">
      <Illustration name="wavingHand" className="size-16 origin-[70%_80%] animate-wiggle sm:size-20" />
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="truncate font-display text-3xl font-semibold sm:text-4xl">Hey {user?.name ?? 'there'}!</h1>
        {others.length > 0 ? (
          <span className="flex items-center gap-2">
            <AvatarStack users={others} max={6} size="sm" />
            <span className="font-semibold text-muted-foreground">
              {others.length === 1 ? `${others[0]?.name} is here` : `${others.length} friends are here`}
            </span>
          </span>
        ) : (
          <span className="font-semibold text-muted-foreground">Ready for a game?</span>
        )}
      </div>
    </section>
  );
}
