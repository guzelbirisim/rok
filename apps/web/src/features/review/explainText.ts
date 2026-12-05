import type { I18n, MessageDescriptor } from '@lingui/core';
import { msg, select } from '@lingui/core/macro';
import type { ChanceBand, Explanation, MotifHit, MotifTarget, PieceName } from '@rok/rules';
import type { TermId } from '@/ui/kit/glossary';
import { joinList } from '../daily/quest';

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

// A piece as the object of a sentence ("wins the knight", "attacks the king"). Its own message per piece,
// because languages like Turkish change the word itself (atı, şahı).
const OBJECT: Record<PieceName, MessageDescriptor> = {
  pawn: msg({ message: 'the pawn', context: 'object of a move' }),
  knight: msg({ message: 'the knight', context: 'object of a move' }),
  bishop: msg({ message: 'the bishop', context: 'object of a move' }),
  rook: msg({ message: 'the rook', context: 'object of a move' }),
  queen: msg({ message: 'the queen', context: 'object of a move' }),
  king: msg({ message: 'the king', context: 'object of a move' }),
};

// The piece a pin holds the other one to ("pins the knight to the king").
const PINNED_TO: Record<PieceName, MessageDescriptor> = {
  pawn: msg({ message: 'to the pawn', context: 'pinned to' }),
  knight: msg({ message: 'to the knight', context: 'pinned to' }),
  bishop: msg({ message: 'to the bishop', context: 'pinned to' }),
  rook: msg({ message: 'to the rook', context: 'pinned to' }),
  queen: msg({ message: 'to the queen', context: 'pinned to' }),
  king: msg({ message: 'to the king', context: 'pinned to' }),
};

function the(i18n: I18n, t: MotifTarget): string {
  return i18n._(OBJECT[t.piece]);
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
export function motifText(i18n: I18n, hit: MotifHit, would = false): string {
  const [first, second] = hit.targets;
  const san = hit.san;
  switch (hit.motif) {
    case 'mate':
      return would ? i18n._(msg`${san} was checkmate.`) : i18n._(msg`${san} is checkmate.`);
    case 'back-rank':
      return would ? i18n._(msg`${san} was checkmate on the back rank.`) : i18n._(msg`${san} is checkmate on the back rank.`);
    case 'hanging': {
      if (!first) return would ? i18n._(msg`${san} would win material.`) : i18n._(msg`${san} wins material.`);
      const piece = the(i18n, first);
      const square = first.square;
      return would ? i18n._(msg`${san} would win ${piece} on ${square}.`) : i18n._(msg`${san} wins ${piece} on ${square}.`);
    }
    case 'fork': {
      const pieces = joinList(
        i18n,
        hit.targets.map((t) => the(i18n, t)),
      );
      return would ? i18n._(msg`${san} would attack ${pieces} at once.`) : i18n._(msg`${san} attacks ${pieces} at once.`);
    }
    case 'pin': {
      const piece = first ? the(i18n, first) : i18n._(msg`a piece`);
      const behind = second ? i18n._(PINNED_TO[second.piece]) : i18n._(msg`to the piece behind it`);
      return would ? i18n._(msg`${san} would pin ${piece} ${behind}.`) : i18n._(msg`${san} pins ${piece} ${behind}.`);
    }
  }
}

/** "You were winning.", "Alice was a bit worse.", "It was about even." */
function wasSentence(i18n: I18n, band: ChanceBand, ctx: ExplainContext): string {
  if (band === 'even') return i18n._(msg`It was about even.`);
  if (ctx.mine) {
    return i18n._(
      msg`${select(band, { winning: 'You were winning.', better: 'You were a bit better.', worse: 'You were a bit worse.', other: 'You were losing.' })}`,
    );
  }
  const name = ctx.moverName;
  return i18n._(
    msg`${select(band, { winning: `${name} was winning.`, better: `${name} was a bit better.`, worse: `${name} was a bit worse.`, other: `${name} was losing.` })}`,
  );
}

/** "After this move you're losing.", "After this move it's about even." */
function afterSentence(i18n: I18n, band: ChanceBand, ctx: ExplainContext): string {
  if (band === 'even') return i18n._(msg`After this move it's about even.`);
  if (ctx.mine) {
    return i18n._(
      msg`${select(band, { winning: "After this move you're winning.", better: "After this move you're a bit better.", worse: "After this move you're a bit worse.", other: "After this move you're losing." })}`,
    );
  }
  const name = ctx.moverName;
  return i18n._(
    msg`${select(band, { winning: `After this move ${name} is winning.`, better: `After this move ${name} is a bit better.`, worse: `After this move ${name} is a bit worse.`, other: `After this move ${name} is losing.` })}`,
  );
}

/** Same band before and after: "This gives away some of the edge, but you're a bit better." */
function edgeSentence(i18n: I18n, band: ChanceBand, ctx: ExplainContext): string {
  if (band === 'even') return i18n._(msg`This gives away some of the edge.`);
  if (ctx.mine) {
    return i18n._(
      msg`${select(band, { winning: "This gives away some of the edge, but you're winning.", better: "This gives away some of the edge, but you're a bit better.", worse: "This gives away some of the edge, but you're a bit worse.", other: "This gives away some of the edge, but you're losing." })}`,
    );
  }
  const name = ctx.moverName;
  return i18n._(
    msg`${select(band, { winning: `This gives away some of the edge, but ${name} is winning.`, better: `This gives away some of the edge, but ${name} is a bit better.`, worse: `This gives away some of the edge, but ${name} is a bit worse.`, other: `This gives away some of the edge, but ${name} is losing.` })}`,
  );
}

function swingText(i18n: I18n, e: Explanation, ctx: ExplainContext): string {
  const { before, after } = e.bands;
  if (before === after) return edgeSentence(i18n, after, ctx);
  return `${wasSentence(i18n, before, ctx)} ${afterSentence(i18n, after, ctx)}`;
}

/** Sentences joined with a space, leaving out the missing ones. */
function sentences(...parts: (string | null)[]): string {
  return parts.filter((p) => p).join(' ');
}

function better(i18n: I18n, e: Explanation): string | null {
  const best = e.bestSan;
  return best ? i18n._(msg`Better was ${best}.`) : null;
}

/** Turns an explanation into a headline and one or two short sentences. */
export function explanationCopy(i18n: I18n, e: Explanation, ctx: ExplainContext): ExplanationCopy {
  const hit = e.motif;
  const { san } = ctx;
  const best = e.bestSan;
  const mateIn = e.mateIn ?? 0;
  switch (e.id) {
    case 'allowed-mate': {
      const reply = hit?.san;
      const text =
        e.mateIn === 1 && reply
          ? i18n._(msg`This walks into checkmate: ${reply} ends the game.`)
          : reply
            ? i18n._(msg`This lets the other side force checkmate in ${mateIn}, starting with ${reply}.`)
            : i18n._(msg`This lets the other side force checkmate in ${mateIn}.`);
      return { headline: i18n._(msg`${san} allowed checkmate`), text: sentences(text, better(i18n, e)), term: 'checkmate' };
    }
    case 'missed-mate': {
      const text =
        e.mateIn === 1 && best
          ? i18n._(msg`${best} was checkmate.`)
          : best
            ? i18n._(msg`There was checkmate in ${mateIn}, starting with ${best}.`)
            : i18n._(msg`There was checkmate in ${mateIn}.`);
      return { headline: i18n._(msg`${san} missed checkmate`), text, term: 'checkmate' };
    }
    case 'back-rank':
      if (e.via === 'allowed') {
        const reply = hit?.san;
        const text = reply
          ? i18n._(msg`The king is stuck on its back rank, so ${reply} is checkmate.`)
          : i18n._(msg`The king is stuck on its back rank, so the reply is checkmate.`);
        return { headline: i18n._(msg`${san} opened the back rank`), text: sentences(text, better(i18n, e)), term: 'back-rank' };
      }
      return {
        headline: i18n._(msg`${san} missed a back-rank mate`),
        text: best ? i18n._(msg`${best} was checkmate on the back rank.`) : i18n._(msg`The best move was checkmate on the back rank.`),
        term: 'back-rank',
      };
    case 'hanging':
    case 'fork':
    case 'pin': {
      if (!hit) break;
      const term = TERMS[hit.motif];
      const piece = hit.targets[0] ? the(i18n, hit.targets[0]) : i18n._(msg`material`);
      if (e.via === 'allowed') {
        const headline = {
          hanging: () => i18n._(msg`${san} left ${piece} hanging`),
          fork: () => i18n._(msg`${san} allowed a fork`),
          pin: () => i18n._(msg`${san} allowed a pin`),
        }[e.id]();
        const motif = motifText(i18n, hit);
        return { headline, text: sentences(i18n._(msg`After this, ${motif}`), better(i18n, e)), term };
      }
      const headline = {
        hanging: () => i18n._(msg`${san} missed winning ${piece}`),
        fork: () => i18n._(msg`${san} missed a fork`),
        pin: () => i18n._(msg`${san} missed a pin`),
      }[e.id]();
      return { headline, text: motifText(i18n, hit, true), term };
    }
    case 'swing':
      break;
  }
  const headline =
    e.chances.before - e.chances.after >= 30 ? i18n._(msg`${san} let the game slip`) : i18n._(msg`${san} gave away some edge`);
  return { headline, text: sentences(swingText(i18n, e, ctx), better(i18n, e)), term: null };
}

const MISSED: Partial<Record<Explanation['id'], MessageDescriptor>> = {
  'missed-mate': msg`There was a checkmate here.`,
  'back-rank': msg`There was a checkmate on the back rank here.`,
  fork: msg`There was a fork here.`,
  pin: msg`There was a pin here.`,
  hanging: msg`There was a piece to win here.`,
};

/** "In the game you played h3 here." */
export function playedHere(i18n: I18n, san: string): string {
  return i18n._(msg`In the game you played ${san} here.`);
}

/**
 * What went wrong, for the retry screen, without giving the answer away: what the opponent could do
 * after the game move, or what kind of chance was missed.
 */
export function retryPrompt(i18n: I18n, e: Explanation, san: string): string {
  const intro = playedHere(i18n, san);
  if (e.via === 'allowed') {
    if (!e.motif) return sentences(intro, i18n._(msg`After that, the other side could force checkmate.`));
    const motif = motifText(i18n, e.motif);
    return sentences(intro, i18n._(msg`After that, ${motif}`));
  }
  const missed = MISSED[e.id];
  return sentences(intro, missed ? i18n._(missed) : i18n._(msg`A stronger move keeps more of your edge.`));
}

/** Why a retry attempt didn't work, again without naming the answer. */
export function tryFeedback(i18n: I18n, e: Explanation, san: string): string {
  if (e.via === 'allowed') {
    if (!e.motif) return i18n._(msg`After ${san}, the other side can force checkmate.`);
    const motif = motifText(i18n, e.motif);
    return i18n._(msg`After ${san}, ${motif}`);
  }
  return i18n._(msg`${san} isn't quite it.`);
}
