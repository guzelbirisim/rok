/** A run of lesson text: plain, a lime move or square (`[[Nc7]]`) or yellow emphasis (`*words*`). */
export type RichPart = { kind: 'text' | 'move' | 'em'; text: string };

const MARKS = /\[\[([^\]]+)\]\]|\*([^*]+)\*/g;

/** Splits lesson text on its two marks. Unclosed marks stay plain text. */
export function parseRichText(source: string): RichPart[] {
  const parts: RichPart[] = [];
  let last = 0;
  for (const m of source.matchAll(MARKS)) {
    const at = m.index ?? 0;
    if (at > last) parts.push({ kind: 'text', text: source.slice(last, at) });
    parts.push(m[1] !== undefined ? { kind: 'move', text: m[1] } : { kind: 'em', text: m[2] ?? '' });
    last = at + m[0].length;
  }
  if (last < source.length) parts.push({ kind: 'text', text: source.slice(last) });
  return parts;
}
