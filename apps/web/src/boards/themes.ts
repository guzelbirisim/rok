import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { CSSProperties } from 'react';

/** Grape, Neon and Mint are free; the rest unlock with achievements (`COSMETICS` in @rok/shared). */
export const BOARD_THEME_IDS = ['grape', 'neon', 'mint', 'walnut', 'ocean', 'sunset', 'felt', 'marble', 'ice', 'starfield'] as const;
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
  /**
   * Optional surface drawn over the square colors (CSS background images, see the helpers below). Only see-through
   * layers, so highlights painted as the square color still show; mini boards keep the plain colors.
   */
  texture?: { light: string; dark: string };
}

/** A square's color plus its theme's texture, for every full-size board. */
export function squareLook(theme: BoardTheme, dark: boolean): CSSProperties {
  const texture = theme.texture && (dark ? theme.texture.dark : theme.texture.light);
  return { backgroundColor: dark ? theme.dark : theme.light, ...(texture ? { backgroundImage: texture } : null) };
}

const svgUrl = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

/** A tiny tiling grain (SVG fractal noise) in one color, `alpha` 0 to 1. */
function noise(frequency: number, alpha: number, rgb: readonly [number, number, number]): string {
  const [r, g, b] = rgb;
  return svgUrl(
    `<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${frequency}' numOctaves='2' seed='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} 0 0 0 ${alpha} 0'/></filter><rect width='64' height='64' filter='url(#n)'/></svg>`,
  );
}

/** Soft stone veins in one color (stretched turbulence, only the strongest lines kept). */
function veins(rgb: readonly [number, number, number]): string {
  const [r, g, b] = rgb;
  return svgUrl(
    `<svg xmlns='http://www.w3.org/2000/svg' width='96' height='96'><filter id='m'><feTurbulence type='turbulence' baseFrequency='0.012 0.04' numOctaves='3' seed='7' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} 0 0 0 -2.2 1.1'/></filter><rect width='96' height='96' filter='url(#m)'/></svg>`,
  );
}

/** Wood grain: fine and wide lines, slightly slanted. */
const grain = (alpha: number) =>
  `repeating-linear-gradient(97deg, rgb(60 25 0 / ${alpha}) 0 1.5px, transparent 1.5px 6px), repeating-linear-gradient(93deg, rgb(60 25 0 / ${alpha * 0.6}) 0 3px, transparent 3px 11px)`;

/** Faint stars at fixed spots of every square, over a soft glow. */
const STARS = [
  'radial-gradient(1px 1px at 20% 30%, #fff 50%, transparent)',
  'radial-gradient(1px 1px at 70% 65%, #fff 50%, transparent)',
  'radial-gradient(1.5px 1.5px at 45% 82%, #ffe14d 50%, transparent)',
  'radial-gradient(1px 1px at 85% 15%, #9fd8ff 50%, transparent)',
  'radial-gradient(120% 120% at 30% 20%, rgb(80 90 200 / 0.35), transparent)',
].join(', ');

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
    blurb: msg`Maple and walnut wood grain`,
    light: '#ecd2a6',
    dark: '#a86a3c',
    texture: { light: grain(0.1), dark: grain(0.18) },
    lightShade: INK_SHADE,
    darkShade: 'rgb(22 12 49 / 0.18)',
    lastMove: 'rgb(184 255 60 / 0.55)',
    selected: 'rgb(60 224 255 / 0.6)',
    moveDot: 'rgb(22 12 49 / 0.32)',
    frame: '#5a3418',
    frameEdge: '#2e1808',
    coords: '#ecd2a6',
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
  felt: {
    id: 'felt',
    label: 'Felt',
    blurb: msg`Tournament green cloth`,
    light: '#efe7cf',
    dark: '#2f7a4c',
    texture: { light: noise(0.8, 0.12, [0, 0, 0]), dark: noise(0.8, 0.22, [0, 0, 0]) },
    lightShade: INK_SHADE,
    darkShade: 'rgb(0 0 0 / 0.2)',
    lastMove: 'rgb(255 225 77 / 0.6)',
    selected: 'rgb(60 224 255 / 0.55)',
    moveDot: 'rgb(22 12 49 / 0.35)',
    frame: '#1f4f33',
    frameEdge: '#0f2a1b',
    coords: '#efe7cf',
  },
  marble: {
    id: 'marble',
    label: 'Marble',
    blurb: msg`White and jade stone`,
    light: '#f4f1ea',
    dark: '#6f978c',
    texture: { light: veins([0.55, 0.5, 0.45]), dark: veins([0.1, 0.25, 0.2]) },
    lightShade: INK_SHADE,
    darkShade: 'rgb(22 12 49 / 0.18)',
    lastMove: 'rgb(255 225 77 / 0.65)',
    selected: 'rgb(60 224 255 / 0.55)',
    moveDot: 'rgb(22 12 49 / 0.32)',
    frame: '#e8e2d6',
    frameEdge: '#9d9484',
    coords: '#5f6f69',
  },
  ice: {
    id: 'ice',
    label: 'Ice',
    blurb: msg`Frosted glass, icy blue`,
    light: '#e6f6ff',
    dark: '#7fb8e0',
    texture: {
      light: `linear-gradient(135deg, rgb(255 255 255 / 0.9) 0 22%, transparent 45%), ${noise(0.9, 0.08, [1, 1, 1])}`,
      dark: `linear-gradient(135deg, rgb(255 255 255 / 0.45) 0 18%, transparent 40%), ${noise(0.9, 0.1, [1, 1, 1])}`,
    },
    lightShade: INK_SHADE,
    darkShade: 'rgb(22 12 49 / 0.15)',
    lastMove: 'rgb(255 225 77 / 0.65)',
    selected: 'rgb(184 255 60 / 0.55)',
    moveDot: 'rgb(22 12 49 / 0.32)',
    frame: '#bfe3fa',
    frameEdge: '#6aa4cc',
    coords: '#2a5f86',
  },
  starfield: {
    id: 'starfield',
    label: 'Starfield',
    blurb: msg`Deep space with tiny stars`,
    light: '#cfd6ff',
    dark: '#141640',
    texture: { light: noise(0.9, 0.06, [0, 0, 0]), dark: STARS },
    lightShade: INK_SHADE,
    darkShade: 'rgb(0 0 0 / 0.3)',
    lastMove: 'rgb(184 255 60 / 0.45)',
    selected: 'rgb(60 224 255 / 0.5)',
    moveDot: 'rgb(255 225 77 / 0.7)',
    frame: '#0e1033',
    frameEdge: '#06071c',
    coords: '#8f97d9',
  },
};

/** The ink used for bezel borders. */
export const BOARD_INK = '#0b0520';
