import type { WeakSpotId, WeakSpotView } from '@rok/shared';
import type { EndgameKind, ReviewMotifs, ReviewPhases, Tactic } from './review';

export interface StoredReview {
  motifs: ReviewMotifs;
  phases: ReviewPhases;
}

const TACTIC_WORDS: Record<Tactic, [string, string]> = {
  fork: ['fork', 'forks'],
  pin: ['pin', 'pins'],
  'back-rank': ['back-rank mate', 'back-rank mates'],
};

const ENDGAME_CAPTIONS: Record<EndgameKind, string> = {
  pawn: 'King and pawn endings slip away',
  rook: 'Rook endings drift to draws',
  minor: 'Bishop and knight endings cost you',
  queen: 'Queen endings get away from you',
  mixed: 'Endgames with many pieces cost you',
};

const OPENING_WELL = 80;
const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

/** Score = 100 x (found + 1) / (found + missed + allowed + 2), with "Missed N, allowed M" style captions. */
export function tacticSpot(tactic: Tactic, reviews: readonly StoredReview[]): { score: number; caption: string } {
  let found = 0;
  let missed = 0;
  let allowed = 0;
  for (const r of reviews) {
    found += r.motifs[tactic].found;
    missed += r.motifs[tactic].missed;
    allowed += r.motifs[tactic].allowed;
  }
  const score = clamp((100 * (found + 1)) / (found + missed + allowed + 2));
  const [one, many] = TACTIC_WORDS[tactic];
  const word = (n: number) => (n === 1 ? one : many);
  let caption: string;
  if (missed > 0 && allowed > 0) caption = `Missed ${missed}, allowed ${allowed}`;
  else if (missed > 0) caption = `You missed ${missed} ${word(missed)} in your last ${reviews.length} games`;
  else if (allowed > 0) caption = `You allowed ${allowed} ${word(allowed)} in your last ${reviews.length} games`;
  else if (found > 0) caption = `You found ${found} ${word(found)} and missed none`;
  else caption = `No ${many} came up yet`;
  return { score, caption };
}

function endgameSpot(reviews: readonly StoredReview[]): { score: number | null; caption: string } {
  let sum = 0;
  let moves = 0;
  const loss = new Map<EndgameKind, number>();
  for (const r of reviews) {
    sum += r.phases.endgame.accuracySum;
    moves += r.phases.endgame.moves;
    for (const [kind, lost] of Object.entries(r.phases.endgame.loss) as [EndgameKind, number][])
      loss.set(kind, (loss.get(kind) ?? 0) + lost);
  }
  if (moves === 0) return { score: null, caption: 'No endgames yet' };
  const worst = [...loss.entries()].sort((a, b) => b[1] - a[1])[0];
  return { score: clamp(sum / moves), caption: worst ? ENDGAME_CAPTIONS[worst[0]] : 'Your endgames are solid' };
}

/** "Italian Game: Two Knights" is shown as "the Italian". */
export function shortOpening(name: string): string {
  return (name.split(':')[0] ?? name).replace(/ (Game|Opening)$/, '').trim();
}

function openingSpot(reviews: readonly StoredReview[]): { score: number | null; caption: string | null } {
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
  return { score, caption: good ? `You know the ${good.name} well` : 'Pick one opening and learn it well' };
}

function clockSpot(reviews: readonly StoredReview[]): { score: number | null; caption: string } {
  const timed = reviews.filter((r) => r.phases.clock.timed);
  if (timed.length === 0) return { score: null, caption: 'Play a timed game to see this' };
  const flags = timed.filter((r) => r.phases.clock.flagged).length;
  const fast = timed.reduce((s, r) => s + r.phases.clock.fastErrors, 0);
  const score = clamp(100 - 15 * flags - 5 * fast);
  if (flags > 0) return { score, caption: `Lost ${flags} ${flags === 1 ? 'game' : 'games'} on time` };
  if (fast > 0) return { score, caption: `${fast} quick ${fast === 1 ? 'mistake' : 'mistakes'} with time to spare` };
  return { score, caption: 'You use your time well' };
}

/** The six bars from a player's latest reviews (spec, Weak spots and plan), in canvas order. */
export function weakSpots(reviews: readonly StoredReview[]): WeakSpotView[] {
  const spot = (id: WeakSpotId, s: { score: number | null; caption: string | null }): WeakSpotView => ({ id, ...s });
  return [
    spot('forks', tacticSpot('fork', reviews)),
    spot('back-rank', tacticSpot('back-rank', reviews)),
    spot('endgames', endgameSpot(reviews)),
    spot('pins', tacticSpot('pin', reviews)),
    spot('openings', openingSpot(reviews)),
    spot('clock', clockSpot(reviews)),
  ];
}
