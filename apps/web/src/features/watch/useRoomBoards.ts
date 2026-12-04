import { type RoomBoards, roomIdOf } from '@rok/shared';
import { skipToken } from '@tanstack/react-query';
import { useSubscription } from '@trpc/tanstack-react-query';
import { useRef, useState } from 'react';
import { useTRPC } from '@/lib/trpc';
import { useRoom } from '../room/RoomProvider';
import { nextClockOffset } from '../session/clockMath';

export interface RoomBoardsFeed {
  /** Null until the first snapshot for the current room arrives (or with no room). */
  boards: RoomBoards | null;
  /** Device time the snapshot arrived, and the clock offset (see clockMath) for correcting its clocks. */
  receivedAt: number;
  offset: number;
  /** This tab is in no room, so there is nothing to watch. */
  noRoom: boolean;
}

/** Mini boards of every live game in the current room. Opens once the room's own feed is live. */
export function useRoomBoards(enabled = true): RoomBoardsFeed {
  const trpc = useTRPC();
  const { ref, snapshot } = useRoom();
  const offset = useRef<number | null>(null);
  const [state, setState] = useState<{ boards: RoomBoards | null; receivedAt: number }>({ boards: null, receivedAt: 0 });
  // The server only serves people in the room, which `rooms.watch` (the snapshot) makes us.
  const input = enabled && ref && snapshot ? { room: ref } : skipToken;
  useSubscription(
    trpc.rooms.watchBoards.subscriptionOptions(input, {
      onData: (boards) => {
        const receivedAt = Date.now();
        // Every game in a snapshot shares its sample time; the first one is as good as any.
        const serverNow = boards.games[0]?.serverNow;
        if (serverNow !== undefined) offset.current = nextClockOffset(offset.current, receivedAt, serverNow);
        setState({ boards, receivedAt });
      },
    }),
  );
  const boards = ref && state.boards?.roomId === roomIdOf(ref) ? state.boards : null;
  return { boards, receivedAt: state.receivedAt, offset: offset.current ?? 0, noRoom: ref === null };
}
