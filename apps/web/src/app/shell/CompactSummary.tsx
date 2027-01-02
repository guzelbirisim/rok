import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { useHub, useServerNow } from '@/features/hub/HubProvider';
import { waitText } from '@/features/hub/search';
import { useRoom } from '@/features/room/RoomProvider';
import { AvatarStack } from '@/ui/kit/AvatarStack';
import { useLearnSummaryText } from './learnSummary';
import { RokLogo } from './RokLogo';

/** What picture-in-picture shows when the current screen has no compact layout: your game, your search, or what you're learning. */
export function CompactSummary() {
  const { snapshot } = useRoom();
  const { t } = useLingui();
  const learning = useLearnSummaryText();
  const { hub } = useHub();
  const search = hub?.search;
  const wait = waitText(useServerNow() - (search?.since ?? 0));
  const members = snapshot?.members ?? [];
  const count = snapshot?.memberCount ?? 0;
  return (
    <div className="flex h-dvh items-center gap-4 overflow-hidden p-4">
      <RokLogo className="h-18 w-16 shrink-0" />
      <div className="flex min-w-0 flex-col gap-2">
        <span className="arcade-title text-3xl text-primary">ROK</span>
        {count > 0 && (
          <span className="flex items-center gap-2">
            <AvatarStack users={members} total={count} max={4} size="xs" />
            <span className="arcade-label truncate text-xs text-muted-foreground">
              {t`${plural(count, { one: 'Just you', other: '# here' })}`}
            </span>
          </span>
        )}
        {hub?.sessionId ? (
          <span className="arcade-label text-sm text-primary">
            <Trans>Your game is on!</Trans>
          </span>
        ) : search ? (
          <span className="arcade-label text-sm text-primary">
            <Trans>Looking for an opponent {wait}</Trans>
          </span>
        ) : learning ? (
          <span className="arcade-label truncate text-sm text-accent">
            <Trans>Learning: {learning}</Trans>
          </span>
        ) : (
          <span className="text-sm text-muted-foreground">
            <Trans>Open the Activity to play</Trans>
          </span>
        )}
      </div>
    </div>
  );
}
