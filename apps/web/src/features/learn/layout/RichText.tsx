import { cn } from '@/lib/utils';
import { parseRichText } from './parseRichText';

/** Lesson text with its two marks: `[[Nc7]]` in lime, `*words*` in yellow. */
export function RichText({ text, className }: { text: string; className?: string }) {
  return (
    <span className={className}>
      {parseRichText(text).map((part, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: parts of a fixed string, never reordered
          key={i}
          className={cn(part.kind === 'move' && 'font-extrabold text-primary', part.kind === 'em' && 'font-extrabold text-star')}
        >
          {part.text}
        </span>
      ))}
    </span>
  );
}
