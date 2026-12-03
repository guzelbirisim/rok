export const BOARD_THEME_IDS = ['mint', 'ocean', 'candy', 'grape'] as const;
export type BoardThemeId = (typeof BOARD_THEME_IDS)[number];

export interface BoardTheme {
  id: BoardThemeId;
  label: string;
  light: string;
  dark: string;
  /** Last-move highlight, drawn over both square colors. */
  lastMove: string;
  /** Selected piece's square. */
  selected: string;
}

export const BOARD_THEMES: Record<BoardThemeId, BoardTheme> = {
  mint: {
    id: 'mint',
    label: 'Mint',
    light: '#eef3d6',
    dark: '#6fae5a',
    lastMove: 'rgb(255 214 64 / 0.55)',
    selected: 'rgb(255 214 64 / 0.75)',
  },
  ocean: {
    id: 'ocean',
    label: 'Ocean',
    light: '#e3efff',
    dark: '#5f8fd6',
    lastMove: 'rgb(124 245 222 / 0.5)',
    selected: 'rgb(124 245 222 / 0.7)',
  },
  candy: {
    id: 'candy',
    label: 'Candy',
    light: '#fff0f4',
    dark: '#ef86ae',
    lastMove: 'rgb(255 222 89 / 0.6)',
    selected: 'rgb(255 222 89 / 0.8)',
  },
  grape: {
    id: 'grape',
    label: 'Grape',
    light: '#f1eaff',
    dark: '#8c6fd8',
    lastMove: 'rgb(255 190 92 / 0.55)',
    selected: 'rgb(255 190 92 / 0.75)',
  },
};
