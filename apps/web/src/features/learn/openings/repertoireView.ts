import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { OpeningColor, RepertoireLineView } from '@rok/shared';
import type { ChipProps } from '@/ui/kit/Chip';

export interface LineGroup {
  key: string;
  color: OpeningColor;
  /** White's first move ("1.e4"), for the "As White: 1.e4" heading; empty for Black. */
  first: string;
  lines: RepertoireLineView[];
}

/** Lines by color, White first; White lines also by their first move, as on the canvas ("As White: 1.e4"). */
export function groupLines(lines: readonly RepertoireLineView[]): LineGroup[] {
  const groups = new Map<string, LineGroup>();
  for (const line of lines) {
    const first = line.color === 'white' ? (line.pgn.split(' ')[0] ?? '') : '';
    const key = `${line.color} ${first}`;
    const group = groups.get(key) ?? { key, color: line.color, first, lines: [] };
    group.lines.push(line);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => (a.key < b.key ? 1 : a.key > b.key ? -1 : 0));
}

/** The line's badge: due reviews first, then learned (every position past box 1), else still learning. */
export function lineBadge(line: RepertoireLineView): { text: MessageDescriptor; tint: NonNullable<ChipProps['tint']> } {
  const due = line.due;
  if (due > 0) return { text: msg`${due} due`, tint: 'orange' };
  if (line.learned) return { text: msg({ message: 'Learned', context: 'repertoire' }), tint: 'primary' };
  return { text: msg({ message: 'Learning', context: 'repertoire' }), tint: 'sky' };
}
