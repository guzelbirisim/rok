import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { BOARD_THEME_IDS, type BoardThemeId, DEFAULT_BOARD_THEME } from '../boards/themes';
import { isLanguageSetting, type LanguageSetting } from '../lib/i18n/locale';

export const PIECE_SETS = ['chessnut', 'classic'] as const;
export type PieceSet = (typeof PIECE_SETS)[number];

export interface Settings {
  sound: boolean;
  boardTheme: BoardThemeId;
  /** Chessnut (Arcade) or the classic react-chessboard pieces. */
  pieceSet: PieceSet;
  /** Slide pieces between squares instead of jumping. */
  pieceAnimation: boolean;
  /** Queue a move while it's the opponent's turn (played as soon as the turn comes back). */
  premoves: boolean;
  /** Minis of the room's other live games beside your own game (wide screens). */
  showOtherGames: boolean;
  /** First-time "How to play" sheets and dismissible tip banners. The "?" buttons always stay. */
  beginnerTips: boolean;
  /** Keys of first-time tips this device has already seen or dismissed. */
  seenTips: string[];
  /** Share anonymous usage data (telemetry). Off stops every client event. */
  usageData: boolean;
  /** Page language; Auto follows Discord, then the browser. */
  language: LanguageSetting;
}

interface SettingsStore extends Settings {
  set(patch: Partial<Settings>): void;
  /** Remembers that a first-time tip was shown or dismissed. */
  markTipSeen(key: string): void;
  /** Shows every first-time tip again. */
  resetTips(): void;
}

const DEFAULTS: Settings = {
  sound: true,
  boardTheme: DEFAULT_BOARD_THEME,
  pieceSet: 'chessnut',
  pieceAnimation: true,
  premoves: true,
  showOtherGames: true,
  beginnerTips: true,
  seenTips: [],
  usageData: true,
  language: 'auto',
};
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
      version: 2,
      migrate: migrateSettings,
      partialize: ({
        sound,
        boardTheme,
        pieceSet,
        pieceAnimation,
        premoves,
        showOtherGames,
        beginnerTips,
        seenTips,
        usageData,
        language,
      }) => ({
        sound,
        boardTheme,
        pieceSet,
        pieceAnimation,
        premoves,
        showOtherGames,
        beginnerTips,
        seenTips,
        usageData,
        language,
      }),
      // Stored values may come from an older build: drop anything that's no longer valid.
      merge: (persisted, current) => ({ ...current, ...sanitizeSettings(persisted) }),
    },
  ),
);

/**
 * Upgrades stored settings from an older version. Version 2 replaced every board theme, so any
 * version 1 theme (mint, ocean, candy, grape) becomes the new default.
 */
export function migrateSettings(persisted: unknown, version: number): unknown {
  if (version < 2 && typeof persisted === 'object' && persisted !== null) {
    const { boardTheme: _old, ...rest } = persisted as Record<string, unknown>;
    return { ...rest, boardTheme: DEFAULT_BOARD_THEME };
  }
  return persisted;
}

/** Keeps only valid stored values; the rest fall back to the defaults. */
export function sanitizeSettings(value: unknown): Partial<Settings> {
  if (typeof value !== 'object' || value === null) return {};
  const v = value as Record<string, unknown>;
  const out: Partial<Settings> = {};
  if (typeof v.sound === 'boolean') out.sound = v.sound;
  if (typeof v.pieceAnimation === 'boolean') out.pieceAnimation = v.pieceAnimation;
  if (typeof v.premoves === 'boolean') out.premoves = v.premoves;
  if (typeof v.showOtherGames === 'boolean') out.showOtherGames = v.showOtherGames;
  if (typeof v.beginnerTips === 'boolean') out.beginnerTips = v.beginnerTips;
  if (typeof v.usageData === 'boolean') out.usageData = v.usageData;
  if (Array.isArray(v.seenTips)) out.seenTips = v.seenTips.filter((k): k is string => typeof k === 'string').slice(-MAX_SEEN_TIPS);
  if (typeof v.boardTheme === 'string' && (BOARD_THEME_IDS as readonly string[]).includes(v.boardTheme))
    out.boardTheme = v.boardTheme as BoardThemeId;
  if (typeof v.pieceSet === 'string' && (PIECE_SETS as readonly string[]).includes(v.pieceSet)) out.pieceSet = v.pieceSet as PieceSet;
  if (isLanguageSetting(v.language)) out.language = v.language;
  return out;
}
