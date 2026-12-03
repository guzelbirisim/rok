import { create } from 'zustand';

interface WebRoomStore {
  /** Website room code the user opened, or null when they're in no room. */
  code: string | null;
  open(code: string): void;
  leave(): void;
}

/** Which website room this tab is in. Inside Discord the room is always the Activity instance. */
export const useWebRoom = create<WebRoomStore>()((set) => ({
  code: null,
  open: (code) => set({ code }),
  leave: () => set({ code: null }),
}));
