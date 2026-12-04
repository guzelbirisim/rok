import { useRouterState } from '@tanstack/react-router';
import { useEffect } from 'react';
import { create } from 'zustand';

const useLearnSummaryStore = create<{ text: string | null }>()(() => ({ text: null }));

/**
 * Learn screens name what the player is learning; picture-in-picture shows it as "Learning: <text>".
 * The text outlives the screen on purpose: PiP unmounts the page and shows the summary instead.
 */
export function useLearnSummary(text: string | null): void {
  useEffect(() => {
    if (text) useLearnSummaryStore.setState({ text });
  }, [text]);
}

/** The Learn summary while the current page is under /learn, else null. */
export function useLearnSummaryText(): string | null {
  const text = useLearnSummaryStore((s) => s.text);
  const inLearn = useRouterState({ select: (s) => s.location.pathname === '/learn' || s.location.pathname.startsWith('/learn/') });
  return inLearn ? text : null;
}
