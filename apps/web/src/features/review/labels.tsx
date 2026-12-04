import type { Classification } from '@rok/rules';
import { BookOpen, Check, CircleAlert, CircleX, Sparkles, Star, ThumbsUp, TriangleAlert, Zap } from 'lucide-react';
import type { ComponentType, SVGProps } from 'react';
import type { Tint } from '@/ui/kit/tints';

export interface ClassificationStyle {
  label: string;
  /** Chess annotation glyph shown next to the move. */
  symbol: string;
  /** Printed on timeline tiles so color is never the only signal (matches MoveTiles for errors). */
  mark: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  /** Arcade fill; ink text and icons sit on it. */
  color: string;
  /** "Re6 {verdict}" in the explanation card. */
  verdict: string;
  /** One friendly line for the move comment. */
  blurb: string;
  /** What the badge means, for the legend (plain words for beginners). */
  explain: string;
}

export const CLASSIFICATION: Record<Classification, ClassificationStyle> = {
  brilliant: {
    label: 'Brilliant',
    symbol: '!!',
    mark: '!!',
    Icon: Sparkles,
    color: '#ff4fd8',
    verdict: 'is brilliant!',
    blurb: 'A daring sacrifice that works!',
    explain: 'You gave up a piece on purpose, and it was the right call.',
  },
  great: {
    label: 'Great',
    symbol: '!',
    mark: '!',
    Icon: Zap,
    color: '#3ce0ff',
    verdict: 'is a great find',
    blurb: 'Spotted the punishment.',
    explain: 'The best answer right after the other player slipped up.',
  },
  best: {
    label: 'Best',
    symbol: '★',
    mark: '',
    Icon: Star,
    color: '#b8ff3c',
    verdict: 'is the best move',
    blurb: "The computer's top pick.",
    explain: 'Exactly the move the computer would play.',
  },
  excellent: {
    label: 'Excellent',
    symbol: '',
    mark: '',
    Icon: ThumbsUp,
    color: '#7ee08a',
    verdict: 'is excellent',
    blurb: 'Almost as good as the best.',
    explain: 'Nearly as strong as the best move.',
  },
  good: {
    label: 'Good',
    symbol: '',
    mark: '',
    Icon: Check,
    color: '#a9b8d9',
    verdict: 'is a good move',
    blurb: 'A solid move.',
    explain: 'A fine move, though a slightly better one was there.',
  },
  book: {
    label: 'Book',
    symbol: '',
    mark: '',
    Icon: BookOpen,
    color: '#d1a77a',
    verdict: 'is a book move',
    blurb: 'Straight from opening theory.',
    explain: 'A well-known opening move that players have used for years.',
  },
  inaccuracy: {
    label: 'Inaccuracy',
    symbol: '?!',
    mark: '·',
    Icon: CircleAlert,
    color: '#ffe14d',
    verdict: 'is an inaccuracy',
    blurb: 'There was something better.',
    explain: 'A small slip. A better move was there.',
  },
  mistake: {
    label: 'Mistake',
    symbol: '?',
    mark: '?',
    Icon: TriangleAlert,
    color: '#ff7a1a',
    verdict: 'is a mistake',
    blurb: 'This gave away some of your edge.',
    explain: 'This gave away a good part of your advantage.',
  },
  blunder: {
    label: 'Blunder',
    symbol: '??',
    mark: '✕',
    Icon: CircleX,
    color: '#ff3b6b',
    verdict: 'is a blunder',
    blurb: 'Ouch, this one hurt.',
    explain: 'A big slip that can lose the game, like leaving a piece to be taken.',
  },
};

/** Badge order in the legend: the proud moments first. */
export const SUMMARY_ORDER: readonly Classification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'blunder',
];

/** The two arrows on the board. */
export const BEST_ARROW = 'rgb(184 255 60 / 0.9)';
export const PLAYED_ARROW = 'rgb(255 122 26 / 0.9)';

/** Ring color of the explanation card for each kind of slip. */
export const ERROR_GLOW = { inaccuracy: 'yellow', mistake: 'orange', blunder: 'coral' } as const satisfies Partial<
  Record<Classification, Tint>
>;
