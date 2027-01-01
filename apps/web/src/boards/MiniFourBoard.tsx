import type { MiniFourState } from '@rok/shared';
import { memo } from 'react';
import { useSettings } from '@/stores/settings';
import { ARMY_COLORS, DEAD_COLOR } from './fourPlayerGeometry';
import { BOARD_THEMES } from './themes';

/** Cell of a 4 Player square like "g14" with Red at the bottom, or null. */
export function fourCell(square: string): { row: number; col: number } | null {
  const m = /^([a-n])(1[0-4]|[1-9])$/.exec(square);
  return m ? { row: 14 - Number(m[2]), col: m[1]!.charCodeAt(0) - 97 } : null;
}

const inCorner = (row: number, col: number) => (row < 3 || row > 10) && (col < 3 || col > 10);

/** Every playable cell's light/dark squares as two paths, built once. */
const [LIGHT_PATH, DARK_PATH] = (() => {
  const light: string[] = [];
  const dark: string[] = [];
  for (let row = 0; row < 14; row++) {
    for (let col = 0; col < 14; col++) {
      if (inCorner(row, col)) continue;
      // d1 (row 13, col 3) is light, like the full board.
      ((row + col) % 2 === 0 ? light : dark).push(`M${col} ${row}h1v1h-1z`);
    }
  }
  return [light.join(''), dark.join('')];
})();

/**
 * 4 Player Chess, small: the 14x14 board with each piece as a dot in its army's color (kings bigger,
 * ringed). Simplified on purpose so a dozen fit on a screen; the full board is one tap away.
 */
export const MiniFourBoard = memo(function MiniFourBoard({ four }: { four: MiniFourState }) {
  const theme = BOARD_THEMES[useSettings((s) => s.boardTheme)];
  const moved = four.lastMove ? [fourCell(four.lastMove.from), fourCell(four.lastMove.to)] : [];
  return (
    <svg viewBox="0 0 14 14" className="block aspect-square w-full" role="img" aria-label="4 Player Chess board">
      <path d={LIGHT_PATH} fill={theme.light} />
      <path d={DARK_PATH} fill={theme.dark} />
      {moved.map((c) => c && <rect key={`${c.row}-${c.col}`} x={c.col} y={c.row} width="1" height="1" fill={theme.highlight} />)}
      {four.pieces.map((p) => {
        const c = fourCell(p.square);
        if (!c) return null;
        const king = p.type === 'k';
        return (
          <circle
            key={p.square}
            cx={c.col + 0.5}
            cy={c.row + 0.5}
            r={king ? 0.44 : 0.32}
            fill={p.live ? ARMY_COLORS[p.army] : DEAD_COLOR}
            stroke="#0b0520"
            strokeWidth={king ? 0.16 : 0.08}
          />
        );
      })}
    </svg>
  );
});
