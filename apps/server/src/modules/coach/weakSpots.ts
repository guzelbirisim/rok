import type { I18n } from '@lingui/core';
import { DEFAULT_LOCALE, type WeakSpotId, type WeakSpotView } from '@rok/shared';
import { i18nFor } from '../../i18n';
import type { EndgameKind, ReviewMotifs, ReviewPhases, Tactic } from './review';

export interface StoredReview {
  motifs: ReviewMotifs;
  phases: ReviewPhases;
}

const ENDGAME_CAPTIONS: Record<EndgameKind, string> = {
  pawn: /*i18n*/ 'King and pawn endings slip away',
  rook: /*i18n*/ 'Rook endings drift to draws',
  minor: /*i18n*/ 'Bishop and knight endings cost you',
  queen: /*i18n*/ 'Queen endings get away from you',
  mixed: /*i18n*/ 'Endgames with many pieces cost you',
};

const OPENING_WELL = 80;
const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

/** The caption for one tactic; whole sentences per tactic, so each language can word them its own way. */
function tacticCaption(i18n: I18n, tactic: Tactic, found: number, missed: number, allowed: number, games: number): string {
  if (missed > 0 && allowed > 0) return i18n._('Missed {missed}, allowed {allowed}', { missed, allowed });
  switch (tactic) {
    case 'fork':
      if (missed > 0)
        return i18n._('You missed {count, plural, one {# fork} other {# forks}} in your last {games} games', { count: missed, games });
      if (allowed > 0)
        return i18n._('You allowed {count, plural, one {# fork} other {# forks}} in your last {games} games', { count: allowed, games });
      if (found > 0) return i18n._('You found {count, plural, one {# fork} other {# forks}} and missed none', { count: found });
      return i18n._('No forks came up yet');
    case 'pin':
      if (missed > 0)
        return i18n._('You missed {count, plural, one {# pin} other {# pins}} in your last {games} games', { count: missed, games });
      if (allowed > 0)
        return i18n._('You allowed {count, plural, one {# pin} other {# pins}} in your last {games} games', { count: allowed, games });
      if (found > 0) return i18n._('You found {count, plural, one {# pin} other {# pins}} and missed none', { count: found });
      return i18n._('No pins came up yet');
    case 'back-rank':
      if (missed > 0)
        return i18n._('You missed {count, plural, one {# back-rank mate} other {# back-rank mates}} in your last {games} games', {
          count: missed,
          games,
        });
      if (allowed > 0)
        return i18n._('You allowed {count, plural, one {# back-rank mate} other {# back-rank mates}} in your last {games} games', {
          count: allowed,
          games,
        });
      if (found > 0)
        return i18n._('You found {count, plural, one {# back-rank mate} other {# back-rank mates}} and missed none', { count: found });
      return i18n._('No back-rank mates came up yet');
  }
}

/** Score = 100 x (found + 1) / (found + missed + allowed + 2), with "Missed N, allowed M" style captions. */
export function tacticSpot(
  tactic: Tactic,
  reviews: readonly StoredReview[],
  i18n: I18n = i18nFor(DEFAULT_LOCALE),
): { score: number; caption: string } {
  let found = 0;
  let missed = 0;
  let allowed = 0;
  for (const r of reviews) {
    found += r.motifs[tactic].found;
    missed += r.motifs[tactic].missed;
    allowed += r.motifs[tactic].allowed;
  }
  const score = clamp((100 * (found + 1)) / (found + missed + allowed + 2));
  return { score, caption: tacticCaption(i18n, tactic, found, missed, allowed, reviews.length) };
}

function endgameSpot(reviews: readonly StoredReview[], i18n: I18n): { score: number | null; caption: string } {
  let sum = 0;
  let moves = 0;
  const loss = new Map<EndgameKind, number>();
  for (const r of reviews) {
    sum += r.phases.endgame.accuracySum;
    moves += r.phases.endgame.moves;
    for (const [kind, lost] of Object.entries(r.phases.endgame.loss) as [EndgameKind, number][])
      loss.set(kind, (loss.get(kind) ?? 0) + lost);
  }
  if (moves === 0) return { score: null, caption: i18n._('No endgames yet') };
  const worst = [...loss.entries()].sort((a, b) => b[1] - a[1])[0];
  return { score: clamp(sum / moves), caption: worst ? i18n._(ENDGAME_CAPTIONS[worst[0]]) : i18n._('Your endgames are solid') };
}

/** "Italian Game: Two Knights" is shown as "the Italian". */
export function shortOpening(name: string): string {
  return (name.split(':')[0] ?? name).replace(/ (Game|Opening)$/, '').trim();
}

function openingSpot(reviews: readonly StoredReview[], i18n: I18n): { score: number | null; caption: string | null } {
  const scored = reviews.filter((r) => r.phases.opening.accuracy !== null);
  if (scored.length === 0) return { score: null, caption: null };
  const score = clamp(scored.reduce((s, r) => s + r.phases.opening.accuracy!, 0) / scored.length);
  const byName = new Map<string, number[]>();
  for (const r of scored) {
    const { name, accuracy } = r.phases.opening;
    if (!name) continue;
    const short = shortOpening(name);
    byName.set(short, [...(byName.get(short) ?? []), accuracy!]);
  }
  // The most played opening that goes well; ties go to the better accuracy.
  const good = [...byName.entries()]
    .map(([name, accs]) => ({ name, n: accs.length, acc: accs.reduce((a, b) => a + b, 0) / accs.length }))
    .filter((o) => o.acc > OPENING_WELL)
    .sort((a, b) => b.n - a.n || b.acc - a.acc)[0];
  return {
    score,
    caption: good ? i18n._('You know the {name} well', { name: good.name }) : i18n._('Pick one opening and learn it well'),
  };
}

function clockSpot(reviews: readonly StoredReview[], i18n: I18n): { score: number | null; caption: string } {
  const timed = reviews.filter((r) => r.phases.clock.timed);
  if (timed.length === 0) return { score: null, caption: i18n._('Play a timed game to see this') };
  const flags = timed.filter((r) => r.phases.clock.flagged).length;
  const fast = timed.reduce((s, r) => s + r.phases.clock.fastErrors, 0);
  const score = clamp(100 - 15 * flags - 5 * fast);
  if (flags > 0) return { score, caption: i18n._('Lost {count, plural, one {# game} other {# games}} on time', { count: flags }) };
  if (fast > 0)
    return {
      score,
      caption: i18n._('{count, plural, one {# quick mistake} other {# quick mistakes}} with time to spare', { count: fast }),
    };
  return { score, caption: i18n._('You use your time well') };
}

/** The six bars from a player's latest reviews (spec, Weak spots and plan), in canvas order, captions in `i18n`'s language. */
export function weakSpots(reviews: readonly StoredReview[], i18n: I18n = i18nFor(DEFAULT_LOCALE)): WeakSpotView[] {
  const spot = (id: WeakSpotId, s: { score: number | null; caption: string | null }): WeakSpotView => ({ id, ...s });
  return [
    spot('forks', tacticSpot('fork', reviews, i18n)),
    spot('back-rank', tacticSpot('back-rank', reviews, i18n)),
    spot('endgames', endgameSpot(reviews, i18n)),
    spot('pins', tacticSpot('pin', reviews, i18n)),
    spot('openings', openingSpot(reviews, i18n)),
    spot('clock', clockSpot(reviews, i18n)),
  ];
}
