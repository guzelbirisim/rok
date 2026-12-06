import { type RoomRef, type RoomSnapshot, roomIdOf } from '@rok/shared';
import { skipToken } from '@tanstack/react-query';
import { useSubscription } from '@trpc/tanstack-react-query';
import { createContext, type ReactNode, useContext, useEffect, useMemo, useRef } from 'react';
import { discordRoom } from '@/lib/discord';
import { setTelemetryExperiments } from '@/lib/telemetry';
import { useTRPC } from '@/lib/trpc';
import { useSession } from '@/stores/session';
import { reloadForNewBuild } from '@/lib/staleChunks';
import { readRoomSnapshot } from './snapshot';
import { useWebRoom } from './store';

export type RoomStatus = 'none' | 'connecting' | 'live' | 'error';

export interface RoomState {
  /** The room this tab is in: the Discord Activity instance, or an opened website room. */
  ref: RoomRef | null;
  /** Latest full snapshot for `ref`; null until the first one arrives. */
  snapshot: RoomSnapshot | null;
  status: RoomStatus;
  error: string | null;
  /** Re-subscribes after an error (e.g. Discord membership check failed). */
  retry: () => void;
}

const RoomContext = createContext<RoomState | null>(null);

function useCurrentRoomRef(): RoomRef | null {
  const code = useWebRoom((s) => s.code);
  return useMemo(() => discordRoom ?? (code ? { kind: 'web', code } : null), [code]);
}

/**
 * Keeps one `rooms.watch` subscription open for the current room while signed in.
 * Holding it open is what makes the user "present" in the room.
 */
export function RoomProvider({ children }: { children: ReactNode }) {
  const trpc = useTRPC();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const ref = useCurrentRoomRef();
  const sub = useSubscription(trpc.rooms.watch.subscriptionOptions(ref && signedIn ? { room: ref } : skipToken));

  // Room data from another build, or shaped unlike this build expects, is never shown: the page reloads into
  // the server's build instead (an old page can meet a new server for a moment during a deploy).
  const read = useMemo(() => (sub.data === undefined ? null : readRoomSnapshot(sub.data)), [sub.data]);
  const good = useRef<RoomSnapshot | null>(null);
  if (read?.ok) good.current = read.snapshot;
  const unusable = read !== null && !read.ok;
  useEffect(() => {
    if (unusable) reloadForNewBuild();
  }, [unusable]);

  const value = useMemo((): RoomState => {
    // A snapshot from the previous room may linger for a moment after switching.
    const latest = read?.ok ? read.snapshot : good.current;
    const snapshot = ref && latest?.roomId === roomIdOf(ref) ? latest : null;
    return { ref, snapshot, status: roomStatus(ref, sub.status, snapshot), error: sub.error?.message ?? null, retry: sub.reset };
  }, [ref, read, sub.status, sub.error, sub.reset]);

  // Launch timing for telemetry: the first room snapshot of this page load.
  const live = value.snapshot !== null;
  useEffect(() => {
    if (live && !performance.getEntriesByName('rok:snapshot').length) performance.mark('rok:snapshot');
  }, [live]);

  // Events carry the room's experiment variants, so results can be split by them.
  const variants = value.snapshot?.experiments.variants;
  useEffect(() => setTelemetryExperiments(variants), [variants]);

  return <RoomContext.Provider value={value}>{children}</RoomContext.Provider>;
}

function roomStatus(ref: RoomRef | null, status: 'idle' | 'connecting' | 'pending' | 'error', snapshot: RoomSnapshot | null): RoomStatus {
  if (!ref) return 'none';
  if (status === 'error') return 'error';
  return snapshot && status === 'pending' ? 'live' : 'connecting';
}

/** The current room and its latest snapshot (members, feature sections). */
export function useRoom(): RoomState {
  const room = useContext(RoomContext);
  if (!room) throw new Error('useRoom must be used inside RoomProvider');
  return room;
}
