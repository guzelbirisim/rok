import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { BOARD_THEME_IDS, type BoardThemeId } from '@/boards/themes';

export interface Settings {
  sound: boolean;
  boardTheme: BoardThemeId;
  /** Slide pieces between squares instead of jumping. */
  pieceAnimation: boolean;
}

interface SettingsStore extends Settings {
  set(patch: Partial<Settings>): void;
}

const DEFAULTS: Settings = { sound: true, boardTheme: 'mint', pieceAnimation: true };

/** Device-local preferences, persisted in localStorage. */
export const useSettings = create<SettingsStore>()(
  persist((set) => ({ ...DEFAULTS, set: (patch) => set(patch) }), {
    name: 'chessdc.settings',
    version: 1,
    partialize: ({ sound, boardTheme, pieceAnimation }) => ({ sound, boardTheme, pieceAnimation }),
    // Stored values may come from an older build: drop anything that's no longer valid.
    merge: (persisted, current) => ({ ...current, ...sanitize(persisted) }),
  }),
);

function sanitize(value: unknown): Partial<Settings> {
  if (typeof value !== 'object' || value === null) return {};
  const v = value as Record<string, unknown>;
  const out: Partial<Settings> = {};
  if (typeof v.sound === 'boolean') out.sound = v.sound;
  if (typeof v.pieceAnimation === 'boolean') out.pieceAnimation = v.pieceAnimation;
  if (typeof v.boardTheme === 'string' && (BOARD_THEME_IDS as readonly string[]).includes(v.boardTheme))
    out.boardTheme = v.boardTheme as BoardThemeId;
  return out;
}
