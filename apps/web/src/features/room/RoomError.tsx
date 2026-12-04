import { DoorOpenIcon, RotateCcwIcon } from 'lucide-react';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/kit/EmptyState';
import { useRoom } from './RoomProvider';
import { useWebRoom } from './store';

/**
 * Shown instead of a room screen when joining the room failed (Discord said no, network gave up):
 * the reason, a retry, and on the website a way out of the room.
 */
export function RoomError({ className }: { className?: string }) {
  const { ref, error, retry } = useRoom();
  const leave = useWebRoom((s) => s.leave);
  return (
    <EmptyState
      illustration="dizzyFace"
      title="Couldn't join the room"
      description={error ?? 'Something went wrong. Try again in a moment.'}
      className={className}
      action={
        <div className="flex flex-wrap justify-center gap-x-2 gap-y-3">
          <Button onClick={retry}>
            <RotateCcwIcon /> Try again
          </Button>
          {ref?.kind === 'web' && (
            <Button variant="secondary" onClick={leave}>
              <DoorOpenIcon /> Leave room
            </Button>
          )}
        </div>
      }
    />
  );
}
