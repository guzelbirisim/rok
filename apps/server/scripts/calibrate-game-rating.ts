/**
 * Links accuracy to rating for `GAME_RATING_ANCHORS` in packages/rules/src/rating/gameRating.ts.
 *
 * Streams a monthly Lichess file (CC0, https://database.lichess.org/), keeps rated blitz, rapid and classical games
 * that Lichess analyzed, and scores both players with the review's own win% and accuracy formulas. Prints the
 * accuracy and the rating at the same percentiles: a game more accurate than 75% of games is worth the rating
 * 75% of players are below. Averages would not do: mean accuracy only goes from 82 at 500 to 91 at 2700 while
 * single games spread by 6, so reading a rating off that curve swings by thousands. No names or games are kept.
 *
 * Run: cd apps/server && npx tsx scripts/calibrate-game-rating.ts [--month 2026-11] [--games 40000]
 */
import { parseArgs } from 'node:util';
import { type Eval, GAME_RATING_MIN_MOVES, moveAccuracy, winPercent } from '@rok/rules';
import { zstdLines } from './learn/zstdFrames';

const PERCENTILES = [1, 5, 10, 25, 50, 75, 90, 95, 99, 99.9];
/** Lichess's evaluation of the start position, in pawns. */
const START_EVAL = '0.18';

function toEval(raw: string): Eval {
  if (raw.startsWith('#')) return { type: 'mate', moves: Math.abs(Number(raw.slice(1))), winner: raw[1] === '-' ? 'black' : 'white' };
  return { type: 'cp', value: Number(raw) * 100 };
}

/** Mean accuracy of White and Black, or null when a side made too few analyzed moves. */
function accuracies(movetext: string): [number, number] | null {
  const wins = [START_EVAL, ...[...movetext.matchAll(/\[%eval ([^\],\s]+)/g)].map((m) => m[1]!)].map((raw) => winPercent(toEval(raw)));
  const moves = wins.length - 1;
  if (moves < GAME_RATING_MIN_MOVES * 2) return null;
  const sums: [number, number] = [0, 0];
  for (let i = 0; i < moves; i++) {
    const change = wins[i + 1]! - wins[i]!;
    sums[i % 2 === 0 ? 0 : 1] += moveAccuracy(i % 2 === 0 ? -change : change);
  }
  return [sums[0] / Math.ceil(moves / 2), sums[1] / Math.floor(moves / 2)];
}

const { values } = parseArgs({ options: { month: { type: 'string', default: '2026-11' }, games: { type: 'string', default: '40000' } } });
const url = `https://database.lichess.org/standard/lichess_db_standard_rated_${values.month}.pgn.zst`;
const res = await fetch(url);
if (!res.ok || !res.body) throw new Error(`${url}: ${res.status}`);

const accuracy: number[] = [];
const ratings: number[] = [];
let headers: Record<string, string> = {};
let kept = 0;
for await (const line of zstdLines(res.body)) {
  const header = /^\[(\w+) "(.*)"\]$/.exec(line);
  if (header) {
    if (header[1] === 'Event') headers = {};
    headers[header[1]!] = header[2]!;
    continue;
  }
  if (!line.includes('[%eval') || !/Rated (Blitz|Rapid|Classical)/i.test(headers.Event ?? '')) continue;
  if (headers.WhiteTitle === 'BOT' || headers.BlackTitle === 'BOT') continue;
  const scores = accuracies(line);
  if (!scores) continue;
  accuracy.push(...scores);
  ratings.push(Number(headers.WhiteElo), Number(headers.BlackElo));
  if (++kept >= Number(values.games)) break;
}

accuracy.sort((a, b) => a - b);
ratings.sort((a, b) => a - b);
console.log(`${kept} games\npercentile  accuracy  rating`);
for (const p of PERCENTILES) {
  const at = Math.floor((p / 100) * (accuracy.length - 1));
  console.log(`${p}  ${accuracy[at]!.toFixed(1)}  ${ratings[at]}`);
}
