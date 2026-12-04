import type { ReactNode } from 'react';
import { useGameScreen } from '@/app/shell/chrome';
import { useLearnSummary } from '@/app/shell/learnSummary';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';

export interface LearnBoardLayoutProps {
  /** Small line above the title, e.g. "Forks · lesson 4". */
  eyebrow?: string;
  title: string;
  /** What to do now: a CoachBubble, a question. Shown in every layout, PiP included. */
  prompt: ReactNode;
  /** The board, usually `<Board8 reserve={…} />`. */
  board: ReactNode;
  /** Step panel, answers, hints. Below the board on phones, hidden in picture-in-picture. */
  panel?: ReactNode;
  /** PiP summary ("Learning: <summary>"); defaults to the title. */
  summary?: string;
}

/**
 * The one layout for every Learn board screen (spec, Screens and flow): three columns on wide screens
 * (title and prompt, board, panel), narrower 240px sides in Discord's focused view, a stack on phones,
 * and only the board and prompt in picture-in-picture. Hides the phone tab bar like a game.
 */
export function LearnBoardLayout({ eyebrow, title, prompt, board, panel, summary }: LearnBoardLayoutProps) {
  useGameScreen();
  useLearnSummary(summary ?? title);
  const compact = useIsCompact();

  if (compact)
    return (
      <div className="flex h-dvh items-center gap-3 overflow-hidden p-2">
        {/* Board8 takes its parent's width, so the wrapper needs one: a square as tall as the window. */}
        <div className="aspect-square h-full shrink-0">{board}</div>
        <div className="min-w-0 flex-1 overflow-hidden text-sm">{prompt}</div>
      </div>
    );

  return (
    <div
      className={cn(
        'grid gap-4 py-2',
        // Phones: title and prompt, then the board, then the panel.
        'grid-cols-1',
        // Wide: three columns; short windows (focused view) keep the sides at 240px.
        // The shell's <main> adds pt-2 (0.5rem) above the page, so it comes off the height too.
        'lg:h-[calc(100dvh-var(--shell-top)-var(--shell-bottom)-0.5rem)] lg:grid-cols-[minmax(240px,300px)_minmax(0,1fr)_minmax(240px,300px)] [@media(max-height:639px)]:lg:grid-cols-[240px_minmax(0,1fr)_240px]',
      )}
    >
      <section className="flex min-h-0 flex-col gap-3">
        <div className="flex flex-col gap-1">
          {eyebrow && <span className="arcade-label text-xs text-accent">{eyebrow}</span>}
          <h1 className="arcade-title text-2xl lg:text-3xl">{title}</h1>
        </div>
        <div className="min-h-0 lg:flex-1">{prompt}</div>
      </section>
      <div className="flex min-h-0 items-start justify-center">{board}</div>
      {panel && <aside className="flex min-h-0 flex-col gap-3 lg:overflow-y-auto">{panel}</aside>}
    </div>
  );
}
