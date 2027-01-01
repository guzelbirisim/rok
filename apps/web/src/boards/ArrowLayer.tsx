import type { Arrow } from 'react-chessboard';
import { ARROW_OPACITY, arrowPoints, type Point } from './boardDrawing';

/** Arrows over a board of `columns` x `rows` squares; it never takes pointer events. */
export function ArrowLayer({
  arrows,
  columns,
  rows,
  cellOf,
}: {
  arrows: readonly Arrow[];
  columns: number;
  rows: number;
  /** A square's top-left corner in squares from the board's; null for one that isn't on it. */
  cellOf: (square: string) => Point | null;
}) {
  if (arrows.length === 0) return null;
  return (
    <svg aria-hidden viewBox={`0 0 ${columns} ${rows}`} className="pointer-events-none absolute inset-0 z-20 size-full">
      {arrows.map(({ startSquare, endSquare, color }) => {
        const from = cellOf(startSquare);
        const to = cellOf(endSquare);
        if (!from || !to || startSquare === endSquare) return null;
        const center = (p: Point) => ({ x: p.x + 0.5, y: p.y + 0.5 });
        return (
          <polygon
            key={`${startSquare}-${endSquare}-${color}`}
            points={arrowPoints(center(from), center(to))}
            fill={color}
            opacity={ARROW_OPACITY}
          />
        );
      })}
    </svg>
  );
}
