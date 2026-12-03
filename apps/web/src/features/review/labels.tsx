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
}

export const CLASSIFICATION: Record<Classification, ClassificationStyle> = {
  brilliant: { label: 'Brilliant', symbol: '!!', Icon: Sparkles, color: '#1fc8b4', blurb: 'A daring sacrifice that works!' },
  great: { label: 'Great', symbol: '!', Icon: Zap, color: '#5b8cff', blurb: 'Spotted the punishment.' },
  best: { label: 'Best', symbol: '★', Icon: Star, color: '#6cc644', blurb: "The computer's top pick." },
  excellent: { label: 'Excellent', symbol: '', Icon: ThumbsUp, color: '#3ddc97', blurb: 'Almost as good as the best.' },
  good: { label: 'Good', symbol: '', Icon: Check, color: '#8fb3d9', blurb: 'A solid move.' },
  book: { label: 'Book', symbol: '', Icon: BookOpen, color: '#c69c6d', blurb: 'Straight from opening theory.' },
  inaccuracy: { label: 'Inaccuracy', symbol: '?!', Icon: CircleAlert, color: '#ffd23f', blurb: 'There was something better.' },
  mistake: { label: 'Mistake', symbol: '?', Icon: TriangleAlert, color: '#ff9f43', blurb: 'This gave away some of your edge.' },
  blunder: { label: 'Blunder', symbol: '??', Icon: CircleX, color: '#ff5c6c', blurb: 'Ouch, this one hurt.' },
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
