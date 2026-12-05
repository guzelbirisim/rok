import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import { detectMotifs, type MotifHit, type PieceName, pieceName } from '../explain';
import { SEE_VALUES, see } from './see';

/**
 * The coach's danger check (training mode): before each of the player's moves, look for checks, captures and
 * threats like strong players do. Checks and captures are pure; threats need an engine search, so the browser
 * runs it and `threatCheck` turns the result into a verdict.
 */

/**
 * What a danger line says, as data: the website words it in the player's language.
 * SANs are the opponent's or the player's moves; pieces and squares are the player's.
 */
export type DangerSay =
  /** Checks line, in check: "You are in check! Move the king, block or capture." */
  | { kind: 'in-check' }
  | { kind: 'no-checks' }
  /** Up to two checking moves for each side; at least one side has some. */
  | { kind: 'checks'; mine: string[]; theirs: string[] }
  /** Captures line, in check: "Deal with the check first." */
  | { kind: 'check-first' }
  | { kind: 'nothing-hangs' }
  /** One to three of the player's pieces the opponent can win, biggest first. */
  | { kind: 'can-be-taken'; risks: { piece: PieceName; square: string; san: string }[] }
  /** Threats line, in check: "You are in check, so that comes first." */
  | { kind: 'threat-in-check' }
  | { kind: 'no-threats' }
  | { kind: 'threat'; threat: ThreatSay };

/** What the opponent's best move would do: mate, a fork, a pin, win a piece, attack one, or just a move. */
export type ThreatSay =
  | { motif: 'mate'; san: string }
  | { motif: 'fork'; san: string; a: PieceName; b: PieceName }
  | { motif: 'pin'; san: string; pinned: PieceName; to: PieceName }
  | { motif: 'hanging'; san: string; piece: PieceName; square: string }
  | { motif: 'attack'; san: string; piece: PieceName }
  | { motif: 'move'; san: string };

export interface DangerItem {
  ok: boolean;
  /** What to tell the player, worded by the website. */
  say: DangerSay;
  /** Moves to draw as arrows (UCI). */
  moves: string[];
  /** Squares to ring. */
  squares: string[];
}

export interface AtRisk {
  square: string;
  piece: PieceName;
  /** The opponent's capture that wins it (UCI and SAN). */
  move: string;
  san: string;
  /** Material the capture wins, in pawns. */
  gain: number;
}

/** Threats need at least this many centipawns gained by moving twice in a row. */
export const THREAT_CP = 150;

/** The same position with the other side to move (a "null move"): no en passant, same castling rights. */
export function flipTurn(fen: string): string {
  const parts = fen.split(' ');
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  parts[3] = '-';
  return parts.join(' ');
}

function load(fen: string): Chess {
  return new Chess(fen, { skipValidation: true });
}

function legalMoves(fen: string): Move[] {
  try {
    return load(fen).moves({ verbose: true });
  } catch {
    return [];
  }
}

/** Checking moves for each side; the side not to move is asked as if it could move now. */
export function checkingMoves(fen: string): { mine: Move[]; theirs: Move[] } {
  const mine = legalMoves(fen).filter((m) => m.san.endsWith('+') || m.san.endsWith('#'));
  // In check, the opponent's checks don't matter yet, and flipping would give an impossible position.
  const theirs = load(fen).inCheck() ? [] : legalMoves(flipTurn(fen)).filter((m) => m.san.endsWith('+') || m.san.endsWith('#'));
  return { mine, theirs };
}

/** The player's pieces (the side to move) the opponent could win right now, biggest first. */
export function piecesAtRisk(fen: string): AtRisk[] {
  const chess = load(fen);
  if (chess.inCheck()) return [];
  const flipped = flipTurn(fen);
  const best = new Map<string, AtRisk>();
  for (const m of legalMoves(flipped)) {
    if (!m.captured || m.captured === 'k' || m.isEnPassant()) continue;
    const gain = see(flipped, `${m.from}${m.to}`);
    if (gain <= 0) continue;
    const old = best.get(m.to);
    if (!old || gain > old.gain) {
      best.set(m.to, { square: m.to, piece: pieceName(m.captured), move: `${m.from}${m.to}${m.promotion ?? ''}`, san: m.san, gain });
    }
  }
  return [...best.values()].sort((a, b) => b.gain - a.gain || (a.square < b.square ? -1 : 1));
}

/** The checks and captures lines of the danger check, for the side to move. */
export function dangerChecks(fen: string): { checks: DangerItem; captures: DangerItem } {
  const chess = load(fen);
  const inCheck = chess.inCheck();
  const { mine, theirs } = checkingMoves(fen);
  let checks: DangerItem;
  if (inCheck) {
    const king = kingSquare(chess, chess.turn());
    checks = { ok: false, say: { kind: 'in-check' }, moves: [], squares: king ? [king] : [] };
  } else if (mine.length === 0 && theirs.length === 0) {
    checks = { ok: true, say: { kind: 'no-checks' }, moves: [], squares: [] };
  } else {
    const sans = (ms: Move[]) => ms.slice(0, 2).map((m) => m.san);
    // Only their checks are a danger; your own are something to look at.
    checks = {
      ok: theirs.length === 0,
      say: { kind: 'checks', mine: sans(mine), theirs: sans(theirs) },
      moves: [...mine.slice(0, 2), ...theirs.slice(0, 2)].map((m) => `${m.from}${m.to}`),
      squares: [],
    };
  }

  const risks = inCheck ? [] : piecesAtRisk(fen);
  const captures: DangerItem =
    risks.length === 0
      ? {
          ok: true,
          say: { kind: inCheck ? 'check-first' : 'nothing-hangs' },
          moves: [],
          squares: [],
        }
      : {
          ok: false,
          say: { kind: 'can-be-taken', risks: risks.slice(0, 3).map((r) => ({ piece: r.piece, square: r.square, san: r.san })) },
          moves: risks.slice(0, 3).map((r) => r.move),
          squares: risks.slice(0, 3).map((r) => r.square),
        };
  return { checks, captures };
}

function kingSquare(chess: Chess, color: 'w' | 'b'): Square | null {
  for (const row of chess.board()) for (const sq of row) if (sq?.type === 'k' && sq.color === color) return sq.square;
  return null;
}

/**
 * The biggest piece of `victim`'s that the piece on `square` attacks (not the king), or null.
 * Used for "Bg4 attacks your queen".
 */
function biggestAttacked(chess: Chess, square: Square, victim: 'w' | 'b'): { square: Square; type: PieceSymbol } | null {
  let best: { square: Square; type: PieceSymbol } | null = null;
  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq || sq.color !== victim || sq.type === 'k' || sq.type === 'p') continue;
      if (!chess.attackers(sq.square, victim === 'w' ? 'b' : 'w').includes(square)) continue;
      if (!best || SEE_VALUES[sq.type] > SEE_VALUES[best.type]) best = { square: sq.square, type: sq.type };
    }
  }
  return best;
}

/** What the opponent wants: the motif of their best move, else what it attacks. */
export function threatSay(flippedFen: string, uci: string): { say: ThreatSay; squares: string[] } {
  const hits = detectMotifs(flippedFen, uci);
  const hit: MotifHit | undefined = hits[0];
  const chess = load(flippedFen);
  const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  const san = move.san;
  if (hit) {
    const [a, b] = hit.targets;
    switch (hit.motif) {
      case 'mate':
      case 'back-rank':
        return { say: { motif: 'mate', san }, squares: hit.squares };
      case 'fork':
        if (a && b) return { say: { motif: 'fork', san, a: a.piece, b: b.piece }, squares: hit.squares };
        break;
      case 'pin':
        if (a && b) return { say: { motif: 'pin', san, pinned: a.piece, to: b.piece }, squares: hit.squares };
        break;
      case 'hanging':
        if (a) return { say: { motif: 'hanging', san, piece: a.piece, square: a.square }, squares: hit.squares };
        break;
    }
  }
  const victim = move.color === 'w' ? 'b' : 'w';
  const target = biggestAttacked(chess, move.to, victim);
  if (target) return { say: { motif: 'attack', san, piece: pieceName(target.type) }, squares: [move.to, target.square] };
  return { say: { motif: 'move', san }, squares: [move.to] };
}

/** Engine score from the side to move's view, as in UCI: centipawns or moves to mate. */
export type ThreatScore = { cp: number } | { mate: number };

const MATE_CP = 100_000;
const asCp = (s: ThreatScore) => ('cp' in s ? s.cp : s.mate > 0 ? MATE_CP - s.mate : -MATE_CP - s.mate);

/**
 * The threats line. `now` is the search of the real position (player to move), `again` the search with the
 * opponent to move again (`flipTurn`), with its best move. A threat is a gain of 150 centipawns or more over
 * the real position, or a forced mate.
 */
export function threatCheck(fen: string, now: ThreatScore | null, again: { score: ThreatScore; best: string | null } | null): DangerItem {
  if (load(fen).inCheck()) return { ok: false, say: { kind: 'threat-in-check' }, moves: [], squares: [] };
  if (!now || !again?.best) return { ok: true, say: { kind: 'no-threats' }, moves: [], squares: [] };
  const mates = 'mate' in again.score && again.score.mate > 0;
  // `now` is the player's view; the opponent's view of the same position is its negation.
  const gain = asCp(again.score) + asCp(now);
  if (!mates && gain < THREAT_CP) return { ok: true, say: { kind: 'no-threats' }, moves: [], squares: [] };
  const { say, squares } = threatSay(flipTurn(fen), again.best);
  return { ok: false, say: { kind: 'threat', threat: say }, moves: [again.best], squares };
}
