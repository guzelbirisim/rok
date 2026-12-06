import { type RoomBoards, roomIdOf, type WatchBoardsInput, type WatchIndex } from '@rok/shared';
import { skipToken } from '@tanstack/react-query';
import { useSubscription } from '@trpc/tanstack-react-query';
import { useMemo, useRef, useState } from 'react';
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

/**
 * Mini boards of the current room's games: the ones `selection` asks for (`ids`, else the first `limit` in
 * Watch all order), so only what's on screen comes over the wire. Null `selection` keeps the feed closed.
 * Opens once the room's own feed is live.
 */
export function useRoomBoards(selection: WatchBoardsInput | null): RoomBoardsFeed {
  const trpc = useTRPC();
  const { ref, snapshot } = useRoom();
  const offset = useRef<number | null>(null);
  const [state, setState] = useState<{ boards: RoomBoards | null; receivedAt: number }>({ boards: null, receivedAt: 0 });
  // Callers build the selection every render; the feed restarts only when what it asks for changes.
  const key = selection ? JSON.stringify(selection) : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` is `selection`'s content
  const stable = useMemo(() => selection, [key]);
  // The server only serves people in the room, which `rooms.watch` (the snapshot) makes us.
  const live = ref !== null && snapshot !== null;
  useSubscription(
    trpc.rooms.watchBoards.subscriptionOptions(stable && live ? { room: ref, ...stable } : skipToken, {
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

/** Every game in the current room's watch feed without boards (Watch all's list); null until it arrives. */
export function useWatchIndex(): WatchIndex | null {
  const trpc = useTRPC();
  const { ref, snapshot } = useRoom();
  const sub = useSubscription(trpc.rooms.watchIndex.subscriptionOptions(ref && snapshot ? { room: ref } : skipToken));
  return ref && sub.data?.roomId === roomIdOf(ref) ? sub.data : null;
}
