import { cn } from '@/lib/utils';
import { parseRichText } from './parseRichText';

/**
 * Lesson text with its two marks: `[[Nc7]]` in lime, `*words*` in yellow. `tinted={false}` keeps the marks bold in
 * the parent's color, for text on a filled or muted surface (a lime answer button would hide lime notation).
 */
export function RichText({ text, className, tinted = true }: { text: string; className?: string; tinted?: boolean }) {
  return (
    <span className={className}>
      {parseRichText(text).map((part, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: parts of a fixed string, never reordered
          key={i}
          className={cn(
            part.kind !== 'text' && 'font-extrabold',
            tinted && part.kind === 'move' && 'text-primary',
            tinted && part.kind === 'em' && 'text-star',
          )}
        >
          {part.text}
        </span>
      ))}
    </span>
  );
}
