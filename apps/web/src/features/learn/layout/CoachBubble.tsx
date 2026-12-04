import type { ReactNode } from 'react';
import { RokLogo } from '@/app/shell/RokLogo';
import { cn } from '@/lib/utils';
import { RichText } from './RichText';

/** The coach speaking: Rok's face and a speech bubble. Long text scrolls inside the bubble, never the page. */
export function CoachBubble({ text, children, className }: { text?: string; children?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex min-h-0 items-start gap-3', className)}>
      <RokLogo className="h-11 w-10 shrink-0" />
      <div className="arcade-panel min-h-0 flex-1 overflow-y-auto p-3 text-[15px] font-bold leading-snug">
        {text && <RichText text={text} />}
        {children}
      </div>
    </div>
  );
}
