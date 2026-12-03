import { uciToMove } from '@chessdc/rules';
import type { Color, VoteTally } from '@chessdc/shared';
import type { CSSProperties } from 'react';

export interface VoteArrowsProps {
  tally: VoteTally[];
  myVote: string | null;
  orientation: Color;
  /** The same reserve the board got, so the overlay matches its size. */
  reserve: number;
  /** Board8's padding around the squares, in px. */
  inset?: number;
}

/** Center of a square in board units (0-8), as seen from `orientation`. */
function center(square: string, orientation: Color): { x: number; y: number } {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  return orientation === 'white' ? { x: file + 0.5, y: 7 - rank + 0.5 } : { x: 7 - file + 0.5, y: rank + 0.5 };
}

/** Arrow thickness in board units: one vote is a thin line, a crowd is a fat one. */
const widthFor = (votes: number) => Math.min(0.5, 0.1 + 0.08 * votes);

/**
 * Live vote arrows over a Board8: one per voted move, thicker with more votes, with a count bubble.
 * The viewer's own vote is green; the leader is drawn on top.
 */
export function VoteArrows({ tally, myVote, orientation, reserve, inset = 6 }: VoteArrowsProps) {
  const moves = tally.filter((t) => t.choice.length >= 4);
  if (moves.length === 0) return null;
  const leader = moves[0]?.choice;
  return (
    <div
      aria-hidden
      style={{ '--board-reserve': `${reserve}px` } as CSSProperties}
      className="board-fit pointer-events-none absolute top-0 left-1/2 z-10 aspect-square -translate-x-1/2"
    >
      <svg
        viewBox="0 0 8 8"
        className="absolute"
        style={{ left: inset, top: inset, width: `calc(100% - ${2 * inset}px)`, height: `calc(100% - ${2 * inset}px)` }}
      >
        {[...moves].reverse().map(({ choice, votes }) => {
          const { from, to } = uciToMove(choice);
          const a = center(from, orientation);
          const b = center(to, orientation);
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const len = Math.hypot(dx, dy);
          const ux = dx / len;
          const uy = dy / len;
          const w = widthFor(votes);
          const head = Math.max(0.32, w * 2.2);
          const tip = { x: b.x - ux * 0.15, y: b.y - uy * 0.15 };
          const base = { x: tip.x - ux * head, y: tip.y - uy * head };
          const color = choice === myVote ? 'var(--primary)' : 'var(--tint, var(--accent))';
          const label = { x: a.x + dx * 0.5, y: a.y + dy * 0.5 };
          return (
            <g key={choice} opacity={choice === leader ? 0.95 : 0.7}>
              <line x1={a.x} y1={a.y} x2={base.x} y2={base.y} stroke={color} strokeWidth={w} strokeLinecap="round" />
              <polygon
                points={`${tip.x},${tip.y} ${base.x - uy * head * 0.6},${base.y + ux * head * 0.6} ${base.x + uy * head * 0.6},${base.y - ux * head * 0.6}`}
                fill={color}
              />
              <circle cx={label.x} cy={label.y} r={0.24} fill="var(--background)" stroke={color} strokeWidth={0.06} />
              <text
                x={label.x}
                y={label.y}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={0.3}
                fontWeight={700}
                fill="var(--foreground)"
                className="font-display"
              >
                {votes}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
