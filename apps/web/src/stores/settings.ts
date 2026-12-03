import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { BOARD_THEME_IDS, type BoardThemeId } from '@/boards/themes';

export interface Settings {
  sound: boolean;
  boardTheme: BoardThemeId;
  /** Slide pieces between squares instead of jumping. */
  pieceAnimation: boolean;
  /** Queue a move while it's the opponent's turn (played as soon as the turn comes back). */
  premoves: boolean;
  /** First-time "How to play" sheets and dismissible tip banners. The "?" buttons always stay. */
  beginnerTips: boolean;
  /** Keys of first-time tips this device has already seen or dismissed. */
  seenTips: string[];
}

interface SettingsStore extends Settings {
  set(patch: Partial<Settings>): void;
  /** Remembers that a first-time tip was shown or dismissed. */
  markTipSeen(key: string): void;
  /** Shows every first-time tip again. */
  resetTips(): void;
}

const DEFAULTS: Settings = { sound: true, boardTheme: 'mint', pieceAnimation: true, premoves: true, beginnerTips: true, seenTips: [] };
/** Keeps the stored list bounded even if keys are ever generated per game. */
const MAX_SEEN_TIPS = 200;

/** Device-local preferences, persisted in localStorage. */
export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      ...DEFAULTS,
      set: (patch) => set(patch),
      markTipSeen: (key) => set((s) => (s.seenTips.includes(key) ? s : { seenTips: [...s.seenTips, key].slice(-MAX_SEEN_TIPS) })),
      resetTips: () => set({ seenTips: [] }),
    }),
    {
      name: 'chessdc.settings',
      version: 1,
      partialize: ({ sound, boardTheme, pieceAnimation, premoves, beginnerTips, seenTips }) => ({
        sound,
        boardTheme,
        pieceAnimation,
        premoves,
        beginnerTips,
        seenTips,
      }),
      // Stored values may come from an older build: drop anything that's no longer valid.
      merge: (persisted, current) => ({ ...current, ...sanitize(persisted) }),
    },
  ),
);

function sanitize(value: unknown): Partial<Settings> {
  if (typeof value !== 'object' || value === null) return {};
  const v = value as Record<string, unknown>;
  const out: Partial<Settings> = {};
  if (typeof v.sound === 'boolean') out.sound = v.sound;
  if (typeof v.pieceAnimation === 'boolean') out.pieceAnimation = v.pieceAnimation;
  if (typeof v.premoves === 'boolean') out.premoves = v.premoves;
  if (typeof v.beginnerTips === 'boolean') out.beginnerTips = v.beginnerTips;
  if (Array.isArray(v.seenTips)) out.seenTips = v.seenTips.filter((k): k is string => typeof k === 'string').slice(-MAX_SEEN_TIPS);
  if (typeof v.boardTheme === 'string' && (BOARD_THEME_IDS as readonly string[]).includes(v.boardTheme))
    out.boardTheme = v.boardTheme as BoardThemeId;
  return out;
}
