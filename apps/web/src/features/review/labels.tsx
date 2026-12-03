import { BookOpen, Check, CircleAlert, CircleX, Sparkles, Star, ThumbsUp, TriangleAlert, Zap } from 'lucide-react';
import type { ComponentType, SVGProps } from 'react';
import type { Classification } from './analysis';

export interface ClassificationStyle {
  label: string;
  /** Chess annotation glyph shown next to the move. */
  symbol: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  color: string;
  /** One friendly line for the move comment. */
  blurb: string;
  /** What the badge means, for the legend (plain words for beginners). */
  explain: string;
}

export const CLASSIFICATION: Record<Classification, ClassificationStyle> = {
  brilliant: {
    label: 'Brilliant',
    symbol: '!!',
    Icon: Sparkles,
    color: '#1fc8b4',
    blurb: 'A daring sacrifice that works!',
    explain: 'You gave up a piece on purpose, and it was the right call.',
  },
  great: {
    label: 'Great',
    symbol: '!',
    Icon: Zap,
    color: '#5b8cff',
    blurb: 'Spotted the punishment.',
    explain: 'The best answer right after the other player slipped up.',
  },
  best: {
    label: 'Best',
    symbol: '★',
    Icon: Star,
    color: '#6cc644',
    blurb: "The computer's top pick.",
    explain: 'Exactly the move the computer would play.',
  },
  excellent: {
    label: 'Excellent',
    symbol: '',
    Icon: ThumbsUp,
    color: '#3ddc97',
    blurb: 'Almost as good as the best.',
    explain: 'Nearly as strong as the best move.',
  },
  good: {
    label: 'Good',
    symbol: '',
    Icon: Check,
    color: '#8fb3d9',
    blurb: 'A solid move.',
    explain: 'A fine move, though a slightly better one was there.',
  },
  book: {
    label: 'Book',
    symbol: '',
    Icon: BookOpen,
    color: '#c69c6d',
    blurb: 'Straight from opening theory.',
    explain: 'A well-known opening move that players have used for years.',
  },
  inaccuracy: {
    label: 'Inaccuracy',
    symbol: '?!',
    Icon: CircleAlert,
    color: '#ffd23f',
    blurb: 'There was something better.',
    explain: 'A small slip. A better move was there.',
  },
  mistake: {
    label: 'Mistake',
    symbol: '?',
    Icon: TriangleAlert,
    color: '#ff9f43',
    blurb: 'This gave away some of your edge.',
    explain: 'This gave away a good part of your advantage.',
  },
  blunder: {
    label: 'Blunder',
    symbol: '??',
    Icon: CircleX,
    color: '#ff5c6c',
    blurb: 'Ouch, this one hurt.',
    explain: 'A big slip that can lose the game, like leaving a piece to be taken.',
  },
};

/** Badge order in the summary: the proud moments first. */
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

/** Inaccuracies, mistakes and blunders: the moves worth a "Show me". */
export function isError(c: Classification): boolean {
  return c === 'inaccuracy' || c === 'mistake' || c === 'blunder';
}

/** Highlights worth jumping to: errors plus brilliant and great moves. */
export function isKeyMoment(c: Classification): boolean {
  return isError(c) || c === 'brilliant' || c === 'great';
}
