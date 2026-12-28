import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { Classification } from '@rok/rules';
import { BookOpen, Check, Shuffle, Star, ThumbsUp, X } from 'lucide-react';
import type { ComponentType, SVGProps } from 'react';
import type { Tint } from '@/ui/kit/tints';

export interface ClassificationStyle {
  label: MessageDescriptor;
  /** Chess annotation glyph printed on timeline tiles, so color is never the only signal. */
  mark: string;
  /** The badge's icon; null draws `mark`. */
  Icon: ComponentType<SVGProps<SVGSVGElement>> | null;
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
    mark: '!!',
    Icon: null,
    color: '#2ee6c5',
    verdict: msg({ message: '{san} is brilliant!' }),
    blurb: msg`A daring sacrifice that works!`,
    explain: msg`You gave up a piece on purpose, and it was the right call.`,
  },
  great: {
    label: msg({ message: 'Great', context: 'move badge' }),
    mark: '!',
    Icon: null,
    color: '#6fb3ff',
    verdict: msg({ message: '{san} is a great find' }),
    blurb: msg`The only good move here.`,
    explain: msg`The only good move in a moment that decided the game. Any other move would have been a blunder.`,
  },
  tricky: {
    label: msg({ message: 'Tricky', context: 'move badge' }),
    mark: '~',
    Icon: Shuffle,
    color: '#c79bff',
    verdict: msg({ message: '{san} is a tricky move' }),
    blurb: msg`Not the best, but only one reply answers it well.`,
    explain: msg`Not the best move, but it makes a threat the other player can answer in only one good way.`,
  },
  best: {
    label: msg({ message: 'Best', context: 'move badge' }),
    mark: '',
    Icon: Star,
    color: '#b8ff3c',
    verdict: msg({ message: '{san} is the best move' }),
    blurb: msg`The computer's top pick.`,
    explain: msg`Exactly the move the computer would play.`,
  },
  excellent: {
    label: msg({ message: 'Excellent', context: 'move badge' }),
    mark: '',
    Icon: ThumbsUp,
    color: '#7ee08a',
    verdict: msg({ message: '{san} is excellent' }),
    blurb: msg`Almost as good as the best.`,
    explain: msg`Nearly as strong as the best move.`,
  },
  good: {
    label: msg({ message: 'Good', context: 'move badge' }),
    mark: '',
    Icon: Check,
    color: '#a9b8d9',
    verdict: msg({ message: '{san} is a good move' }),
    blurb: msg`A solid move.`,
    explain: msg`A fine move, though a slightly better one was there.`,
  },
  book: {
    label: msg({ message: 'Book', context: 'move badge' }),
    mark: '',
    Icon: BookOpen,
    color: '#d1a77a',
    verdict: msg({ message: '{san} is a book move' }),
    blurb: msg`Straight from opening theory.`,
    explain: msg`A well-known opening move that players have used for years.`,
  },
  inaccuracy: {
    label: msg({ message: 'Inaccuracy', context: 'move badge' }),
    mark: '?!',
    Icon: null,
    color: '#ffe14d',
    verdict: msg({ message: '{san} is an inaccuracy' }),
    blurb: msg`There was something better.`,
    explain: msg`A small slip. A better move was there.`,
  },
  mistake: {
    label: msg({ message: 'Mistake', context: 'move badge' }),
    mark: '?',
    Icon: null,
    color: '#ff7a1a',
    verdict: msg({ message: '{san} is a mistake' }),
    blurb: msg`This gave away some of your edge.`,
    explain: msg`This gave away a good part of your advantage.`,
  },
  miss: {
    label: msg({ message: 'Miss', context: 'move badge' }),
    mark: '✕',
    Icon: X,
    color: '#ff8f8f',
    verdict: msg({ message: '{san} is a miss' }),
    blurb: msg`A big chance got away.`,
    explain: msg`The other player slipped up, or checkmate was there, and this move let the chance go.`,
  },
  blunder: {
    label: msg({ message: 'Blunder', context: 'move badge' }),
    mark: '??',
    Icon: null,
    color: '#ff3b6b',
    verdict: msg({ message: '{san} is a blunder' }),
    blurb: msg`Ouch, this one hurt.`,
    explain: msg`A big slip that can lose the game, like leaving a piece to be taken.`,
  },
};

/** Order in the legend and the report's table: chess.com's, the proud moments first. */
export const SUMMARY_ORDER: readonly Classification[] = [
  'brilliant',
  'great',
  'tricky',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

/** The two arrows on the board. */
export const BEST_ARROW = 'rgb(184 255 60 / 0.9)';
export const PLAYED_ARROW = 'rgb(255 122 26 / 0.9)';

/** Ring color of the explanation card for each kind of slip. */
export const ERROR_GLOW = { inaccuracy: 'yellow', mistake: 'orange', miss: 'pink', blunder: 'coral' } as const satisfies Partial<
  Record<Classification, Tint>
>;
