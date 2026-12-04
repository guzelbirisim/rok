import { create } from 'zustand';

interface SimulBoardStore {
  /**
   * The board each simul session shows big for this viewer (the host's current board, a spectator's
   * focused board), by session id. It lives outside the game view, which is rebuilt whenever the
   * layout switches (picture-in-picture in Discord), so the pick survives that.
   */
  picked: Record<string, string | null>;
  pick(sessionId: string, seat: string | null): void;
}

export const useSimulBoards = create<SimulBoardStore>()((set) => ({
  picked: {},
  pick: (sessionId, seat) => set((s) => ({ picked: { ...s.picked, [sessionId]: seat } })),
}));
