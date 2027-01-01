import type { EffectsPackId } from '@rok/shared';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { BOARD_THEME_IDS, type BoardThemeId, DEFAULT_BOARD_THEME } from '../boards/themes';
import { isLanguageSetting, type LanguageSetting } from '../lib/i18n/locale';

/** Chessnut and Classic are free; the rest unlock with achievements (`COSMETICS` in @rok/shared). */
export const PIECE_SETS = ['chessnut', 'classic', 'gold', 'glow', 'toy', 'kiwen', 'firi', 'fantasy'] as const;
export type PieceSet = (typeof PIECE_SETS)[number];
/** Capture effect packs (`COSMETICS` kind 'effects'). All are paid and nobody owns one yet. */
export const EFFECTS_PACKS = ['arcadeBlast'] as const satisfies readonly EffectsPackId[];
/** Where the game screen puts the clocks: slim bars right above and below the board, or the big seat cards in a side panel. */
export const CLOCK_POSITIONS = ['board', 'panel'] as const;
export type ClockPosition = (typeof CLOCK_POSITIONS)[number];
/** Kinds of sound effect, each with its own switch (`playSound` knows which kind each sound is). */
export const SOUND_CATEGORIES = ['moves', 'turn', 'alerts', 'results', 'interface', 'reactions'] as const;
export type SoundCategory = (typeof SOUND_CATEGORIES)[number];

export interface Settings {
  /** Master volume of sound effects, 0 to 100; 0 is off. */
  volume: number;
  /** Kinds of sound turned off; every other kind plays (so a kind added later starts on). */
  mutedSounds: SoundCategory[];
  /** Board colors. Signed in, it follows the board equipped on your account (`features/settings/cosmetics`). */
  boardTheme: BoardThemeId;
  /** Piece art; signed in, it follows the set equipped on your account. */
  pieceSet: PieceSet;
  /** Slide pieces between squares instead of jumping. */
  pieceAnimation: boolean;
  /** The capture effects pack this device shows; played only while the account owns it (`useBoardFx`). Null: plain captures. */
  effectsPack: EffectsPackId | null;
  /** Where the clocks go; null follows the default (`useDefaultClockPosition` in features/session/clockPosition). */
  clockPosition: ClockPosition | null;
  /** Queue a move while it's the opponent's turn (played as soon as the turn comes back). */
  premoves: boolean;
  /** Minis of the room's other live games beside your own game (wide screens). */
  showOtherGames: boolean;
  /** Emoji reactions in games: Off hides other people's and the button to send them. */
  reactions: boolean;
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
  volume: 100,
  mutedSounds: [],
  boardTheme: DEFAULT_BOARD_THEME,
  pieceSet: 'chessnut',
  pieceAnimation: true,
  effectsPack: null,
  clockPosition: null,
  premoves: true,
  showOtherGames: true,
  reactions: true,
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
      version: 3,
      migrate: migrateSettings,
      partialize: ({
        volume,
        mutedSounds,
        boardTheme,
        pieceSet,
        pieceAnimation,
        effectsPack,
        clockPosition,
        premoves,
        showOtherGames,
        reactions,
        beginnerTips,
        seenTips,
        usageData,
        language,
      }) => ({
        volume,
        mutedSounds,
        boardTheme,
        pieceSet,
        pieceAnimation,
        effectsPack,
        clockPosition,
        premoves,
        showOtherGames,
        reactions,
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
 * version 1 theme (mint, ocean, candy, grape) becomes the new default. Version 3 replaced the sound
 * switch with a volume: sound off becomes volume 0.
 */
export function migrateSettings(persisted: unknown, version: number): unknown {
  if (typeof persisted !== 'object' || persisted === null) return persisted;
  let out = persisted as Record<string, unknown>;
  if (version < 2) out = { ...out, boardTheme: DEFAULT_BOARD_THEME };
  if (version < 3) {
    const { sound, ...rest } = out;
    out = sound === false ? { ...rest, volume: 0 } : rest;
  }
  return out;
}

/** Keeps only valid stored values; the rest fall back to the defaults. */
export function sanitizeSettings(value: unknown): Partial<Settings> {
  if (typeof value !== 'object' || value === null) return {};
  const v = value as Record<string, unknown>;
  const out: Partial<Settings> = {};
  if (typeof v.volume === 'number' && Number.isFinite(v.volume)) out.volume = Math.round(Math.min(100, Math.max(0, v.volume)));
  if (Array.isArray(v.mutedSounds)) out.mutedSounds = SOUND_CATEGORIES.filter((c) => (v.mutedSounds as unknown[]).includes(c));
  if (typeof v.pieceAnimation === 'boolean') out.pieceAnimation = v.pieceAnimation;
  if (v.effectsPack === null || (typeof v.effectsPack === 'string' && (EFFECTS_PACKS as readonly string[]).includes(v.effectsPack)))
    out.effectsPack = v.effectsPack as EffectsPackId | null;
  if (v.clockPosition === null || (typeof v.clockPosition === 'string' && (CLOCK_POSITIONS as readonly string[]).includes(v.clockPosition)))
    out.clockPosition = v.clockPosition as ClockPosition | null;
  if (typeof v.premoves === 'boolean') out.premoves = v.premoves;
  if (typeof v.showOtherGames === 'boolean') out.showOtherGames = v.showOtherGames;
  if (typeof v.reactions === 'boolean') out.reactions = v.reactions;
  if (typeof v.beginnerTips === 'boolean') out.beginnerTips = v.beginnerTips;
  if (typeof v.usageData === 'boolean') out.usageData = v.usageData;
  if (Array.isArray(v.seenTips)) out.seenTips = v.seenTips.filter((k): k is string => typeof k === 'string').slice(-MAX_SEEN_TIPS);
  if (typeof v.boardTheme === 'string' && (BOARD_THEME_IDS as readonly string[]).includes(v.boardTheme))
    out.boardTheme = v.boardTheme as BoardThemeId;
  if (typeof v.pieceSet === 'string' && (PIECE_SETS as readonly string[]).includes(v.pieceSet)) out.pieceSet = v.pieceSet as PieceSet;
  if (isLanguageSetting(v.language)) out.language = v.language;
  return out;
}
