import type { ChanceBand, Explanation, MotifHit, MotifTarget } from '@rok/rules';
import type { TermId } from '@/ui/kit/glossary';

export interface ExplanationCopy {
  /** Short headline for the report's turning point: "Re6 allowed a fork". */
  headline: string;
  /** One or two plain sentences for the explanation card. */
  text: string;
  /** The chess word the explanation leans on, for a Term next to it. */
  term: TermId | null;
}

export interface ExplainContext {
  /** SAN of the move being explained. */
  san: string;
  /** The viewer played this move ("You were winning" rather than "White was winning"). */
  mine: boolean;
  /** Who played it, when it wasn't the viewer: "White", "Alice". */
  moverName: string;
}

function the(t: MotifTarget): string {
  return `the ${t.piece}`;
}

/** "the king and the rook", "the king, the rook and the queen". */
function list(targets: readonly MotifTarget[]): string {
  const names = targets.map(the);
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

const TERMS: Record<MotifHit['motif'], TermId> = {
  mate: 'checkmate',
  'back-rank': 'back-rank',
  hanging: 'hanging-piece',
  fork: 'fork',
  pin: 'pin',
};

/**
 * One sentence for what a move does, e.g. for a hint: "Nxe5 wins the pawn on e5." With `would`
 * it talks about a move that wasn't played: "Nc7+ would attack the king and the rook at once."
 */
export function motifText(hit: MotifHit, would = false): string {
  const [first, second] = hit.targets;
  const verb = (now: string, then: string) => `${hit.san} ${would ? then : now}`;
  switch (hit.motif) {
    case 'mate':
      return `${verb('is', 'was')} checkmate.`;
    case 'back-rank':
      return `${verb('is', 'was')} checkmate on the back rank.`;
    case 'hanging':
      return `${verb('wins', 'would win')} ${first ? `${the(first)} on ${first.square}` : 'material'}.`;
    case 'fork':
      return `${verb('attacks', 'would attack')} ${list(hit.targets)} at once.`;
    case 'pin':
      return `${verb('pins', 'would pin')} ${first ? the(first) : 'a piece'} to ${second ? the(second) : 'the piece behind it'}.`;
  }
}

const BAND_WORDS: Record<ChanceBand, string> = {
  winning: 'winning',
  better: 'a bit better',
  even: 'about even',
  worse: 'a bit worse',
  losing: 'losing',
};

function swingText(e: Explanation, ctx: ExplainContext): string {
  const { before, after } = e.bands;
  const subject = ctx.mine ? 'You' : ctx.moverName;
  const was = ctx.mine ? 'were' : 'was';
  const now = (band: ChanceBand) =>
    band === 'even' ? "it's about even" : `${ctx.mine ? "you're" : `${ctx.moverName} is`} ${BAND_WORDS[band]}`;
  if (before === after) {
    return `This gives away some of the edge${after === 'even' ? '' : `, but ${now(after)}`}.`;
  }
  const start = before === 'even' ? 'It was about even' : `${subject} ${was} ${BAND_WORDS[before]}`;
  return `${start}. After this move ${now(after)}.`;
}

function better(e: Explanation): string {
  return e.bestSan ? ` Better was ${e.bestSan}.` : '';
}

/** Turns an explanation into a headline and one or two short sentences. */
export function explanationCopy(e: Explanation, ctx: ExplainContext): ExplanationCopy {
  const hit = e.motif;
  const { san } = ctx;
  switch (e.id) {
    case 'allowed-mate': {
      const text =
        e.mateIn === 1 && hit
          ? `This walks into checkmate: ${hit.san} ends the game.`
          : `This lets the other side force checkmate in ${e.mateIn}${hit ? `, starting with ${hit.san}` : ''}.`;
      return { headline: `${san} allowed checkmate`, text: text + better(e), term: 'checkmate' };
    }
    case 'missed-mate': {
      const text =
        e.mateIn === 1 && e.bestSan
          ? `${e.bestSan} was checkmate.`
          : `There was checkmate in ${e.mateIn}${e.bestSan ? `, starting with ${e.bestSan}` : ''}.`;
      return { headline: `${san} missed checkmate`, text, term: 'checkmate' };
    }
    case 'back-rank':
      if (e.via === 'allowed') {
        return {
          headline: `${san} opened the back rank`,
          text: `The king is stuck on its back rank, so ${hit?.san ?? 'the reply'} is checkmate.${better(e)}`,
          term: 'back-rank',
        };
      }
      return {
        headline: `${san} missed a back-rank mate`,
        text: `${e.bestSan ?? 'The best move'} was checkmate on the back rank.`,
        term: 'back-rank',
      };
    case 'hanging':
    case 'fork':
    case 'pin': {
      if (!hit) break;
      const term = TERMS[hit.motif];
      const piece = hit.targets[0] ? the(hit.targets[0]) : 'material';
      if (e.via === 'allowed') {
        const headline = { hanging: `${san} left ${piece} hanging`, fork: `${san} allowed a fork`, pin: `${san} allowed a pin` }[e.id];
        return { headline, text: `After this, ${motifText(hit)}${better(e)}`, term };
      }
      const headline = { hanging: `${san} missed winning ${piece}`, fork: `${san} missed a fork`, pin: `${san} missed a pin` }[e.id];
      return { headline, text: motifText(hit, true), term };
    }
    case 'swing':
      break;
  }
  const headline = e.chances.before - e.chances.after >= 30 ? `${san} let the game slip` : `${san} gave away some edge`;
  return { headline, text: swingText(e, ctx) + better(e), term: null };
}

const MISSED: Partial<Record<Explanation['id'], string>> = {
  'missed-mate': 'There was a checkmate here.',
  'back-rank': 'There was a checkmate on the back rank here.',
  fork: 'There was a fork here.',
  pin: 'There was a pin here.',
  hanging: 'There was a piece to win here.',
};

/**
 * What went wrong, for the retry screen, without giving the answer away: what the opponent could do
 * after the game move, or what kind of chance was missed.
 */
export function retryPrompt(e: Explanation, san: string): string {
  const intro = `In the game you played ${san} here.`;
  if (e.via === 'allowed') {
    return e.motif ? `${intro} After that, ${motifText(e.motif)}` : `${intro} After that, the other side could force checkmate.`;
  }
  return `${intro} ${MISSED[e.id] ?? 'A stronger move keeps more of your edge.'}`;
}

/** Why a retry attempt didn't work, again without naming the answer. */
export function tryFeedback(e: Explanation, san: string): string {
  if (e.via === 'allowed') return e.motif ? `After ${san}, ${motifText(e.motif)}` : `After ${san}, the other side can force checkmate.`;
  return `${san} isn't quite it.`;
}
