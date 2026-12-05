import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';

/** Grape, Neon and Mint are free; the rest unlock with achievements (`COSMETICS` in @rok/shared). */
export const BOARD_THEME_IDS = ['grape', 'neon', 'mint', 'walnut', 'ocean', 'sunset'] as const;
export type BoardThemeId = (typeof BOARD_THEME_IDS)[number];

export const DEFAULT_BOARD_THEME: BoardThemeId = 'grape';

export interface BoardTheme {
  id: BoardThemeId;
  /** A name, like Chessnut: stays English in every language. */
  label: string;
  /** One short line for the settings picker. */
  blurb: MessageDescriptor;
  light: string;
  dark: string;
  /** Inset bottom shadow that gives each square its tile look. */
  lightShade: string;
  darkShade: string;
  /** Last-move overlay, drawn over both square colors. */
  lastMove: string;
  /** Selected piece's square, also an overlay. */
  selected: string;
  /** Legal-move dots and capture rings. */
  moveDot: string;
  /** The bezel around the squares. */
  frame: string;
  /** The solid bottom edge under the bezel. */
  frameEdge: string;
  /** Coordinates printed on the bezel. */
  coords: string;
  /** Optional glow ring around the squares (Neon night). */
  glow?: string;
}

const INK_SHADE = 'rgb(22 12 49 / 0.07)';

export const BOARD_THEMES: Record<BoardThemeId, BoardTheme> = {
  grape: {
    id: 'grape',
    label: 'Grape candy',
    blurb: msg`Soft candy squares`,
    light: '#f1ecff',
    dark: '#9c87f0',
    lightShade: INK_SHADE,
    darkShade: 'rgb(22 12 49 / 0.18)',
    lastMove: 'rgb(184 255 60 / 0.62)',
    selected: 'rgb(60 224 255 / 0.7)',
    moveDot: 'rgb(22 12 49 / 0.32)',
    frame: '#2f1d6b',
    frameEdge: '#1a0f42',
    coords: '#b9add9',
  },
  neon: {
    id: 'neon',
    label: 'Neon night',
    blurb: msg`Dark squares, lime glow`,
    light: '#2c1e63',
    dark: '#1d1247',
    lightShade: 'rgb(0 0 0 / 0.25)',
    darkShade: 'rgb(0 0 0 / 0.35)',
    lastMove: 'rgb(184 255 60 / 0.32)',
    selected: 'rgb(60 224 255 / 0.4)',
    moveDot: 'rgb(184 255 60 / 0.7)',
    frame: '#130a2e',
    frameEdge: '#0b0520',
    coords: '#7d6bb8',
    glow: '0 0 0 2px #b8ff3c, 0 0 24px rgb(184 255 60 / 0.35)',
  },
  mint: {
    id: 'mint',
    label: 'Mint toy',
    blurb: msg`Cream and mint, orange bezel`,
    light: '#fff5d6',
    dark: '#45c4a5',
    lightShade: INK_SHADE,
    darkShade: 'rgb(22 12 49 / 0.2)',
    lastMove: 'rgb(255 225 77 / 0.75)',
    selected: 'rgb(255 122 26 / 0.55)',
    moveDot: 'rgb(22 12 49 / 0.32)',
    frame: '#ff7a1a',
    frameEdge: '#b34e05',
    coords: '#3d1c00',
  },
  walnut: {
    id: 'walnut',
    label: 'Walnut',
    blurb: msg`Classic wood, brown bezel`,
    light: '#f0d9b5',
    dark: '#b58863',
    lightShade: INK_SHADE,
    darkShade: 'rgb(22 12 49 / 0.18)',
    lastMove: 'rgb(184 255 60 / 0.55)',
    selected: 'rgb(60 224 255 / 0.6)',
    moveDot: 'rgb(22 12 49 / 0.32)',
    frame: '#6b4423',
    frameEdge: '#3f2612',
    coords: '#f0d9b5',
  },
  ocean: {
    id: 'ocean',
    label: 'Ocean',
    blurb: msg`Sky and sea blue, navy bezel`,
    light: '#e4f4ff',
    dark: '#5aa2d8',
    lightShade: INK_SHADE,
    darkShade: 'rgb(22 12 49 / 0.18)',
    lastMove: 'rgb(255 225 77 / 0.7)',
    selected: 'rgb(184 255 60 / 0.6)',
    moveDot: 'rgb(22 12 49 / 0.32)',
    frame: '#123d6b',
    frameEdge: '#0a2440',
    coords: '#a9d2f2',
  },
  sunset: {
    id: 'sunset',
    label: 'Sunset',
    blurb: msg`Peach and coral, berry bezel`,
    light: '#ffe8d4',
    dark: '#f0876a',
    lightShade: INK_SHADE,
    darkShade: 'rgb(22 12 49 / 0.2)',
    lastMove: 'rgb(255 225 77 / 0.7)',
    selected: 'rgb(60 224 255 / 0.6)',
    moveDot: 'rgb(22 12 49 / 0.32)',
    frame: '#7a1f4a',
    frameEdge: '#4a0f2c',
    coords: '#ffc9b0',
  },
};

/** The ink used for bezel borders. */
export const BOARD_INK = '#0b0520';
