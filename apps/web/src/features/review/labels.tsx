import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { Classification } from '@rok/rules';
import { BookOpen, Check, CircleAlert, CircleX, Sparkles, Star, ThumbsUp, TriangleAlert, Zap } from 'lucide-react';
import type { ComponentType, SVGProps } from 'react';
import type { Tint } from '@/ui/kit/tints';

export interface ClassificationStyle {
  label: MessageDescriptor;
  /** Chess annotation glyph shown next to the move. */
  symbol: string;
  /** Printed on timeline tiles so color is never the only signal (matches MoveTiles for errors). */
  mark: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  /** Arcade fill; ink text and icons sit on it. */
  color: string;
  /** "Re6 is a mistake" in the explanation card; render with `{ san }`. */
  verdict: MessageDescriptor;
  /** One friendly line for the move comment. */
  blurb: MessageDescriptor;
  /** What the badge means, for the legend (plain words for beginners). */
  explain: MessageDescriptor;
}

export const CLASSIFICATION: Record<Classification, ClassificationStyle> = {
  brilliant: {
    label: msg({ message: 'Brilliant', context: 'move badge' }),
    symbol: '!!',
    mark: '!!',
    Icon: Sparkles,
    color: '#ff4fd8',
    verdict: msg({ message: '{san} is brilliant!' }),
    blurb: msg`A daring sacrifice that works!`,
    explain: msg`You gave up a piece on purpose, and it was the right call.`,
  },
  great: {
    label: msg({ message: 'Great', context: 'move badge' }),
    symbol: '!',
    mark: '!',
    Icon: Zap,
    color: '#3ce0ff',
    verdict: msg({ message: '{san} is a great find' }),
    blurb: msg`Spotted the punishment.`,
    explain: msg`The best answer right after the other player slipped up.`,
  },
  best: {
    label: msg({ message: 'Best', context: 'move badge' }),
    symbol: '★',
    mark: '',
    Icon: Star,
    color: '#b8ff3c',
    verdict: msg({ message: '{san} is the best move' }),
    blurb: msg`The computer's top pick.`,
    explain: msg`Exactly the move the computer would play.`,
  },
  excellent: {
    label: msg({ message: 'Excellent', context: 'move badge' }),
    symbol: '',
    mark: '',
    Icon: ThumbsUp,
    color: '#7ee08a',
    verdict: msg({ message: '{san} is excellent' }),
    blurb: msg`Almost as good as the best.`,
    explain: msg`Nearly as strong as the best move.`,
  },
  good: {
    label: msg({ message: 'Good', context: 'move badge' }),
    symbol: '',
    mark: '',
    Icon: Check,
    color: '#a9b8d9',
    verdict: msg({ message: '{san} is a good move' }),
    blurb: msg`A solid move.`,
    explain: msg`A fine move, though a slightly better one was there.`,
  },
  book: {
    label: msg({ message: 'Book', context: 'move badge' }),
    symbol: '',
    mark: '',
    Icon: BookOpen,
    color: '#d1a77a',
    verdict: msg({ message: '{san} is a book move' }),
    blurb: msg`Straight from opening theory.`,
    explain: msg`A well-known opening move that players have used for years.`,
  },
  inaccuracy: {
    label: msg({ message: 'Inaccuracy', context: 'move badge' }),
    symbol: '?!',
    mark: '·',
    Icon: CircleAlert,
    color: '#ffe14d',
    verdict: msg({ message: '{san} is an inaccuracy' }),
    blurb: msg`There was something better.`,
    explain: msg`A small slip. A better move was there.`,
  },
  mistake: {
    label: msg({ message: 'Mistake', context: 'move badge' }),
    symbol: '?',
    mark: '?',
    Icon: TriangleAlert,
    color: '#ff7a1a',
    verdict: msg({ message: '{san} is a mistake' }),
    blurb: msg`This gave away some of your edge.`,
    explain: msg`This gave away a good part of your advantage.`,
  },
  blunder: {
    label: msg({ message: 'Blunder', context: 'move badge' }),
    symbol: '??',
    mark: '✕',
    Icon: CircleX,
    color: '#ff3b6b',
    verdict: msg({ message: '{san} is a blunder' }),
    blurb: msg`Ouch, this one hurt.`,
    explain: msg`A big slip that can lose the game, like leaving a piece to be taken.`,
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
