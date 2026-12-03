import { useRoom } from '@/features/room/RoomProvider';
import { AvatarStack } from '@/ui/kit/AvatarStack';
import { Logo } from './NavLinks';

/** What picture-in-picture shows when the current screen has no compact layout: who's here. */
export function CompactSummary() {
  const { snapshot } = useRoom();
  const members = snapshot?.members ?? [];
  return (
    <div className="flex h-dvh items-center gap-4 overflow-hidden p-4">
      <Logo className="size-16 shrink-0 rounded-3xl [&_img]:size-12" />
      <div className="flex min-w-0 flex-col gap-2">
        <span className="font-display text-2xl leading-none font-semibold">chessdc</span>
        {members.length > 0 && (
          <span className="flex items-center gap-2">
            <AvatarStack users={members} max={4} size="xs" />
            <span className="truncate text-sm font-semibold text-muted-foreground">
              {members.length === 1 ? 'Just you' : `${members.length} here`}
            </span>
          </span>
        )}
        <span className="text-sm text-muted-foreground">Open the Activity to play</span>
      </div>
    </div>
  );
}
