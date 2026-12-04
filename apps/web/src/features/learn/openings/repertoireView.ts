import type { RepertoireLineView } from '@rok/shared';
import type { ChipProps } from '@/ui/kit/Chip';

export interface LineGroup {
  key: string;
  /** "As White: 1.e4", "As Black" */
  title: string;
  lines: RepertoireLineView[];
}

/** Lines by color, White first; White lines also by their first move, as on the canvas ("As White: 1.e4"). */
export function groupLines(lines: readonly RepertoireLineView[]): LineGroup[] {
  const groups = new Map<string, LineGroup>();
  for (const line of lines) {
    const first = line.color === 'white' ? (line.pgn.split(' ')[0] ?? '') : '';
    const key = `${line.color} ${first}`;
    const title = line.color === 'white' ? `As White${first ? `: ${first}` : ''}` : 'As Black';
    const group = groups.get(key) ?? { key, title, lines: [] };
    group.lines.push(line);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => (a.key < b.key ? 1 : a.key > b.key ? -1 : 0));
}

/** The line's badge: due reviews first, then learned (every position past box 1), else still learning. */
export function lineBadge(line: RepertoireLineView): { text: string; tint: NonNullable<ChipProps['tint']> } {
  if (line.due > 0) return { text: `${line.due} due`, tint: 'orange' };
  if (line.learned) return { text: 'Learned', tint: 'primary' };
  return { text: 'Learning', tint: 'sky' };
}
