import { uciToMove } from '@rok/rules';
import type { Color, VoteTally } from '@rok/shared';

export interface VoteArrowsProps {
  /** Most votes first, as the server sends it. */
  tally: VoteTally[];
  orientation: Color;
}

const TALLY_COLORS = ['var(--primary)', 'var(--accent)', 'var(--pink)', 'var(--star)', 'var(--warning)', 'var(--candy-blue)'] as const;

/** The color of the `rank`-th most voted move: its arrow on the board and its row in the tally share it. */
export function tallyColor(rank: number): string {
  return TALLY_COLORS[rank % TALLY_COLORS.length]!;
}

/** Center of a square in board units (0-8), as seen from `orientation`. */
function center(square: string, orientation: Color): { x: number; y: number } {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  return orientation === 'white' ? { x: file + 0.5, y: 7 - rank + 0.5 } : { x: 7 - file + 0.5, y: rank + 0.5 };
}

/** Arrow thickness in board units: one vote is a thin line, a crowd is a fat one. */
const widthFor = (votes: number) => Math.min(0.42, 0.12 + 0.06 * votes);

/**
 * Live vote arrows, passed as Board8's `overlay` so they line up with the squares: one per voted move, thicker with more votes,
 * with a count bubble at its tip. Colors follow the tally's order; the leader is drawn on top.
 */
export function VoteArrows({ tally, orientation }: VoteArrowsProps) {
  const moves = tally.map((t, rank) => ({ ...t, rank })).filter((t) => t.choice.length >= 4);
  if (moves.length === 0) return null;
  return (
    <svg aria-hidden viewBox="0 0 8 8" className="pointer-events-none absolute inset-0 z-10 size-full">
      {[...moves].reverse().map(({ choice, votes, rank }) => {
        const { from, to } = uciToMove(choice);
        const a = center(from, orientation);
        const b = center(to, orientation);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        const ux = dx / len;
        const uy = dy / len;
        const w = widthFor(votes);
        const head = Math.max(0.34, w * 2.2);
        const tip = { x: b.x - ux * 0.32, y: b.y - uy * 0.32 };
        const base = { x: tip.x - ux * head, y: tip.y - uy * head };
        const color = tallyColor(rank);
        return (
          <g key={choice} opacity={rank === 0 ? 0.95 : 0.8}>
            <line x1={a.x} y1={a.y} x2={base.x} y2={base.y} stroke={color} strokeWidth={w} strokeLinecap="round" />
            <polygon
              points={`${tip.x},${tip.y} ${base.x - uy * head * 0.6},${base.y + ux * head * 0.6} ${base.x + uy * head * 0.6},${base.y - ux * head * 0.6}`}
              fill={color}
            />
            <circle cx={b.x} cy={b.y} r={0.27} fill={color} stroke="var(--ink)" strokeWidth={0.07} />
            <text
              x={b.x}
              y={b.y}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={0.3}
              fontWeight={800}
              fill="var(--ink)"
              className="font-sans"
            >
              {votes}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
