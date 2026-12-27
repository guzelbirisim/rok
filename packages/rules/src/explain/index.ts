/**
 * Move explanations from a few tactical patterns. Pure, no engine, no language model.
 *
 * Two entry points:
 *
 * - `detectMotifs(fen, uci): MotifHit[]` says what playing one move shows, most important first:
 *   - `mate`: the move gives checkmate.
 *   - `back-rank`: checkmate by a rook or queen along the king's home rank while the king's own pieces box it in
 *     (reported instead of `mate`).
 *   - `hanging`: the move captures material that wins something: the piece was undefended, or the capturer is
 *     cheaper. `gain` is the material won in pawns (a defended capture counts the capturer as lost).
 *   - `fork`: the moved piece attacks two or more pieces it could win: the king, something worth more than itself,
 *     or something undefended. Pawns are never fork targets.
 *   - `pin`: the moved bishop, rook or queen lines up an enemy piece in front of the king or a more valuable piece.
 *     Pins that already existed from the piece's old square are not reported.
 *   Each hit carries the move (UCI and SAN), the moving piece, the from and to squares, the targets (square and
 *   piece name) and `squares` to highlight. The check is static: it doesn't ask whether the tactic works, so feed it
 *   engine moves when you need sound ones. Discovered attacks are not recognised. Throws on an illegal move.
 *
 * - `explainMove(input): Explanation` says why a played move cost something, given the position before it (`fen`),
 *   the move (`played`), the engine's best move there (`best`), the engine's best reply after the played move
 *   (`reply`) and the evaluations (White's view) before and after. In order it reports:
 *   1. `allowed-mate` (or `back-rank` when the reply mates that way): the move let the opponent force mate.
 *   2. `missed-mate` (or `back-rank` when the best move mated that way): the mover had a forced mate and lost it.
 *   3. `hanging`, `fork` or `pin` with `via: 'allowed'`: the opponent's best reply shows it. A capture that only
 *      takes back what the played move took is a trade, not a hanging piece.
 *   4. `fork`, `pin` or `hanging` with `via: 'missed'`: the best move would have shown it.
 *   5. `swing`: none of the above; use `chances` and `bands` (the mover's winning chances before and after).
 *   `squares` lists what to highlight and `motif` holds the full hit. Callers turn the data into words.
 *
 * `chanceBand(win)` names a winning chance (0-100) for copy: winning, better, even, worse, losing.
 */
import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';
import { type Eval, winPercentFor } from '../analysis/eval';
import { otherSide, type Side, sideOf, uciToMove } from '../standard';

export type PieceName = 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king';
export type Motif = 'mate' | 'back-rank' | 'hanging' | 'fork' | 'pin';

export interface MotifTarget {
  square: string;
  piece: PieceName;
}

export interface MotifHit {
  motif: Motif;
  /** The move showing the motif, in UCI and SAN. */
  move: string;
  san: string;
  /** The moving piece (the promoted piece after a promotion). */
  piece: PieceName;
  from: string;
  to: string;
  /** Mate: the king. Hanging: the captured piece. Fork: the attacked pieces. Pin: the pinned piece, then the one behind it. */
  targets: MotifTarget[];
  /** Material won in pawns (hanging only, otherwise null). */
  gain: number | null;
  /** Squares worth highlighting: where the piece lands plus the targets. */
  squares: string[];
}

export type ExplanationId = 'allowed-mate' | 'missed-mate' | 'back-rank' | 'hanging' | 'fork' | 'pin' | 'swing';
export type ChanceBand = 'winning' | 'better' | 'even' | 'worse' | 'losing';

export interface ExplainInput {
  /** Position before the played move. */
  fen: string;
  /** The move played, UCI. */
  played: string;
  /** Engine's best move in `fen`; null if unknown. */
  best: string | null;
  /** Engine's best reply in the position after `played`; null if unknown or the game ended. */
  reply?: string | null;
  /** Evaluation before and after the played move, White's view. */
  before: Eval;
  after: Eval;
}

export interface Explanation {
  id: ExplanationId;
  /** Whose move shows the pattern: the opponent's reply ('allowed') or the skipped best move ('missed'); null for swing. */
  via: 'allowed' | 'missed' | null;
  /** The side that played the move being explained. */
  mover: Side;
  /** The key move: the reply for 'allowed', the best move for 'missed'; null for swing. */
  motif: MotifHit | null;
  /** Moves until mate for the mate patterns, otherwise null. */
  mateIn: number | null;
  /** SAN of the engine's best move in `fen`, null if unknown or it was the move played. */
  bestSan: string | null;
  /** The mover's winning chances (0-100) before and after the move. */
  chances: { before: number; after: number };
  bands: { before: ChanceBand; after: ChanceBand };
  squares: string[];
}

const NAMES: Record<PieceSymbol, PieceName> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const VALUES: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const FILES = 'abcdefgh';
const DIAGONALS: readonly [number, number][] = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];
const LINES: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export function pieceName(piece: PieceSymbol): PieceName {
  return NAMES[piece];
}

/** Names a winning chance (0-100) from the side it belongs to. */
export function chanceBand(win: number): ChanceBand {
  if (win >= 85) return 'winning';
  if (win >= 60) return 'better';
  if (win > 40) return 'even';
  if (win > 15) return 'worse';
  return 'losing';
}

function square(file: number, rank: number): Square | null {
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return `${FILES[file]}${rank + 1}` as Square;
}

function coords(sq: string): [number, number] {
  return [FILES.indexOf(sq[0]!), Number(sq[1]) - 1];
}

function kingSquare(chess: Chess, color: Color): Square {
  return chess.findPiece({ type: 'k', color })[0]!;
}

function makeHit(motif: Motif, move: Move, targets: MotifTarget[], gain: number | null = null): MotifHit {
  const piece = move.promotion ?? move.piece;
  return {
    motif,
    move: move.lan,
    san: move.san,
    piece: NAMES[piece],
    from: move.from,
    to: move.to,
    targets,
    gain,
    squares: [...new Set([move.to, ...targets.map((t) => t.square)])],
  };
}

/** Mate along the home rank by a rook or queen, with the king's own pieces in front of it. */
function isBackRankMate(chess: Chess, mover: Color): boolean {
  const victim = chess.turn();
  const king = kingSquare(chess, victim);
  const [file, rank] = coords(king);
  const home = victim === 'w' ? 0 : 7;
  if (rank !== home) return false;
  const checkers = chess.attackers(king, mover);
  const alongRank = checkers.every((sq) => {
    const p = chess.get(sq);
    return (p?.type === 'r' || p?.type === 'q') && coords(sq)[1] === home;
  });
  if (!alongRank) return false;
  const forward = victim === 'w' ? 1 : 6;
  return [file - 1, file, file + 1].some((f) => {
    const sq = square(f, forward);
    return sq !== null && chess.get(sq)?.color === victim;
  });
}

/** What the capture wins, in pawns, assuming the victim takes back when it can. */
function captureGain(chess: Chess, move: Move): number {
  if (!move.captured) return 0;
  const mover = move.color;
  const victim = chess.turn();
  // The king may only take back when no other attacker covers the square.
  const covered = chess.attackers(move.to, mover).length > 0;
  const defended = chess.attackers(move.to, victim).some((sq) => chess.get(sq)?.type !== 'k' || !covered);
  return VALUES[move.captured] - (defended ? VALUES[move.promotion ?? move.piece] : 0);
}

function forkTargets(chess: Chess, move: Move): MotifTarget[] {
  const mover = move.color;
  const victim = chess.turn();
  const own = move.promotion ?? move.piece;
  const ownValue = own === 'k' ? 100 : VALUES[own];
  const targets: MotifTarget[] = [];
  for (const row of chess.board()) {
    for (const p of row) {
      if (!p || p.color !== victim || p.type === 'p') continue;
      if (!chess.attackers(p.square, mover).includes(move.to)) continue;
      const winnable = p.type === 'k' || VALUES[p.type] > ownValue || chess.attackers(p.square, victim).length === 0;
      if (winnable) targets.push({ square: p.square, piece: NAMES[p.type] });
    }
  }
  return targets;
}

/** Pins made by the line piece on `from`: [pinned square, square behind]. */
function pinsFrom(chess: Chess, from: Square): [Square, Square][] {
  const piece = chess.get(from);
  if (!piece || !['b', 'r', 'q'].includes(piece.type)) return [];
  const directions = piece.type === 'b' ? DIAGONALS : piece.type === 'r' ? LINES : [...DIAGONALS, ...LINES];
  const [file, rank] = coords(from);
  const pins: [Square, Square][] = [];
  for (const [df, dr] of directions) {
    const hits: Square[] = [];
    for (let f = file + df, r = rank + dr; hits.length < 2; f += df, r += dr) {
      const sq = square(f, r);
      if (!sq) break;
      if (chess.get(sq)) hits.push(sq);
    }
    if (hits.length < 2) continue;
    const front = chess.get(hits[0]!)!;
    const back = chess.get(hits[1]!)!;
    if (front.color === piece.color || back.color === piece.color || front.type === 'k') continue;
    if (back.type === 'k' || VALUES[back.type] > VALUES[front.type]) pins.push([hits[0]!, hits[1]!]);
  }
  return pins;
}

/** What playing `uci` in `fen` shows, most important first. See the file header. */
export function detectMotifs(fen: string, uci: string): MotifHit[] {
  const before = new Chess(fen);
  const chess = new Chess(fen);
  const move = chess.move(uciToMove(uci));

  if (chess.isCheckmate()) {
    const king = kingSquare(chess, chess.turn());
    return [makeHit(isBackRankMate(chess, move.color) ? 'back-rank' : 'mate', move, [{ square: king, piece: 'king' }])];
  }

  const hits: MotifHit[] = [];
  const gain = captureGain(chess, move);
  // En passant takes the pawn beside the landing square.
  const takenOn = move.isEnPassant() ? `${move.to[0]}${move.from[1]}` : move.to;
  const hanging = move.captured && gain >= 1 ? makeHit('hanging', move, [{ square: takenOn, piece: NAMES[move.captured] }], gain) : null;
  if (hanging && gain >= 3) hits.push(hanging);

  const fork = forkTargets(chess, move);
  if (fork.length >= 2) hits.push(makeHit('fork', move, fork));

  const old = new Set(pinsFrom(before, move.from).map(([a, b]) => a + b));
  const pin = pinsFrom(chess, move.to).find(([a, b]) => !old.has(a + b));
  if (pin) {
    const [front, back] = pin;
    hits.push(
      makeHit('pin', move, [
        { square: front, piece: NAMES[chess.get(front)!.type] },
        { square: back, piece: NAMES[chess.get(back)!.type] },
      ]),
    );
  }

  if (hanging && gain < 3) hits.push(hanging);
  return hits;
}

/** The motifs that explain a move short of mate. */
type Tactic = MotifHit & { motif: 'hanging' | 'fork' | 'pin' };

/** Why a played move cost something. See the file header for the order of checks. */
export function explainMove(input: ExplainInput): Explanation {
  const { fen, played, best, before, after } = input;
  const reply = input.reply ?? null;
  const game = new Chess(fen);
  const playedMove = game.move(uciToMove(played));
  const afterFen = game.fen();
  const mover = sideOf(playedMove.color);
  const opponent = otherSide(mover);
  const chances = { before: winPercentFor(before, mover), after: winPercentFor(after, mover) };
  const bestSan = best && best !== played ? new Chess(fen).move(uciToMove(best)).san : null;
  const base = { mover, bestSan, chances, bands: { before: chanceBand(chances.before), after: chanceBand(chances.after) } };
  const result = (id: ExplanationId, via: Explanation['via'], motif: MotifHit | null, mateIn: number | null = null): Explanation => ({
    ...base,
    id,
    via,
    motif,
    mateIn,
    squares: motif?.squares ?? [],
  });

  const opponentMatesBefore = before.type === 'mate' && before.winner === opponent;
  const moverMatesAfter = after.type === 'mate' && after.winner === mover;

  if (after.type === 'mate' && after.winner === opponent && !opponentMatesBefore) {
    const hit = reply ? (detectMotifs(afterFen, reply)[0] ?? null) : null;
    if (hit?.motif === 'back-rank') return result('back-rank', 'allowed', hit, after.moves);
    return result('allowed-mate', 'allowed', hit, after.moves);
  }
  if (before.type === 'mate' && before.winner === mover && !moverMatesAfter) {
    const hit = best ? (detectMotifs(fen, best)[0] ?? null) : null;
    if (hit?.motif === 'back-rank') return result('back-rank', 'missed', hit, before.moves);
    return result('missed-mate', 'missed', hit, before.moves);
  }

  if (reply) {
    const took = playedMove.captured ? VALUES[playedMove.captured] : 0;
    const hit = detectMotifs(afterFen, reply).find(
      (h): h is Tactic => h.motif === 'fork' || h.motif === 'pin' || (h.motif === 'hanging' && (h.gain ?? 0) - took >= 1),
    );
    if (hit) return result(hit.motif, 'allowed', hit);
  }

  if (best && best !== played) {
    const playedTo = played.slice(2, 4);
    const hit = detectMotifs(fen, best).find(
      (h): h is Tactic => h.motif === 'fork' || h.motif === 'pin' || (h.motif === 'hanging' && h.targets[0]?.square !== playedTo),
    );
    if (hit) return result(hit.motif, 'missed', hit);
  }

  return result('swing', null, null);
}
