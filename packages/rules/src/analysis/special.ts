import { Chess, type Color, type Square } from 'chess.js';
import { detectMotifs } from '../explain';
import { flipTurn } from '../learn/danger';
import { SEE_VALUES, see } from '../learn/see';
import { uciToMove } from '../standard';

/** What the opponent has to come out ahead, in pawns, when taking the piece: a knight for two pawns is still a sacrifice. */
const SACRIFICE = 1;

/** Whether `by` could win a piece on `square`, whoever is to move. */
function isEnPrise(chess: Chess, fen: string, square: Square, by: Color): boolean {
  return chess.attackers(square, by).some((from) => see(fen, from + square) >= SACRIFICE);
}

/**
 * Whether the move offers a piece (knight or bigger): the opponent has a legal capture that wins it, counting the
 * recaptures and what the move itself took. Either the moved piece or one the move uncovers; a piece that was
 * already lost before the move is no offer.
 */
export function isSacrifice(fenBefore: string, uci: string): boolean {
  const chess = new Chess(fenBefore);
  const move = chess.move(uciToMove(uci));
  const taken = move.captured ? SEE_VALUES[move.captured] : 0;
  const fen = move.after;
  let before: Chess | null = null;
  return chess.moves({ verbose: true }).some((reply) => {
    if (!reply.captured || reply.captured === 'p') return false;
    // Taking a new queen costs the mover only the pawn it was.
    if (reply.to === move.to && move.promotion) return false;
    if (see(fen, reply.lan) - taken < SACRIFICE) return false;
    if (reply.to === move.to) return true;
    before ??= new Chess(fenBefore);
    return !isEnPrise(before, fenBefore, reply.to, reply.color);
  });
}

/** Whether `uci` takes back on the square where `previous` (played in `fenBefore`) just took something. */
export function isRecapture(fenBefore: string, previous: string, uci: string): boolean {
  const square = previous.slice(2, 4);
  return uci.slice(2, 4) === square && new Chess(fenBefore).get(square as Square) !== undefined;
}

type Threat = 'sacrifice' | 'fork' | 'mate';

/** Whether the side that just moved would mate next if the opponent passed. */
function threatensMate(fenAfter: string): boolean {
  if (new Chess(fenAfter).inCheck()) return false;
  return new Chess(flipTurn(fenAfter), { skipValidation: true }).moves().some((san) => san.endsWith('#'));
}

function threatsOf(fen: string, uci: string): Set<Threat> {
  const threats = new Set<Threat>();
  if (isSacrifice(fen, uci)) threats.add('sacrifice');
  if (detectMotifs(fen, uci).some((hit) => hit.motif === 'fork')) threats.add('fork');
  if (threatensMate(new Chess(fen).move(uciToMove(uci)).after)) threats.add('mate');
  return threats;
}

/** Whether the move makes a threat (a sacrifice, a fork or mate next) the best move doesn't make. Retreats don't count. */
export function isTricky(fen: string, uci: string, best: string): boolean {
  const forward = fen.split(' ')[1] === 'b' ? -1 : 1;
  if ((Number(uci[3]) - Number(uci[1])) * forward < 0) return false;
  const threats = threatsOf(fen, uci);
  if (threats.size === 0) return false;
  const better = threatsOf(fen, best);
  return [...threats].some((threat) => !better.has(threat));
}
