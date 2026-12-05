import { ARMIES, type Army, type ArmyStatus, type Board, type Piece, partnerOf, ROOK_STARTS, startBoard } from './board';
import {
  applyToBoard,
  attacked,
  type EnPassant,
  inCheck,
  isLive,
  kingSquare,
  legalMoves,
  type Move,
  moveUci,
  type Position,
} from './moves';

/**
 * A game of 4 Player Chess with chess.com's rules
 * (https://support.chess.com/en/articles/8614233-4-player-chess-4pc, https://www.chess.com/terms/4-player-chess).
 *
 * Free-for-all: play for points; checkmates count the moment they happen; an eliminated army turns grey and
 * stays as obstacles worth nothing; a player who resigns or flags leaves a live king that walks at random.
 * The game ends when one player is left. Teams: Red+Yellow against Blue+Green; partners can't take each
 * other; mate and stalemate only count once the stuck player's turn comes; the first mate wins.
 */

export type Variant = 'ffa' | 'teams';

export type OutReason = 'checkmated' | 'stalemated' | 'king-captured' | 'resigned' | 'timeout' | 'abandoned' | 'claimed' | 'empty';

export type EndReason =
  | 'checkmate'
  | 'stalemate'
  | 'king-captured'
  | 'resign'
  | 'timeout'
  | 'abandoned'
  | 'claim'
  | 'threefold'
  | 'fifty-move'
  | 'insufficient';

export type ScoreReason = 'capture' | 'checkmate' | 'stalemate' | 'double-check' | 'triple-check' | 'draw' | 'last-standing';

export type FourEvent =
  | { kind: 'score'; ply: number; army: Army; points: number; reason: ScoreReason; target: Army | null }
  | { kind: 'out'; ply: number; army: Army; reason: OutReason; by: Army | null };

export interface PlayerState {
  status: ArmyStatus;
  /** Why the army stopped playing (zombies too). */
  reason: OutReason | null;
  points: number;
}

export interface FourOutcome {
  /** FFA: the armies with the most points (players only). Teams: the winning pair. Empty for a Teams draw. */
  winners: Army[];
  reason: EndReason;
  draw: boolean;
  /**
   * The army whose fall ended the game (mated, stalemated, lost its king, resigned, flagged or left),
   * so everyone can see why it's over; null for draws by rule and claims. Absent in games stored before it existed.
   */
  loser?: Army | null;
}

export interface FourGame {
  variant: Variant;
  board: Board;
  /** Whose move it is; always an active army while the game runs. */
  turn: Army;
  players: Record<Army, PlayerState>;
  castling: Record<Army, number[]>;
  enPassant: Partial<Record<Army, EnPassant>>;
  /** Moves played, zombie moves included. */
  ply: number;
  /** Moves since the last capture, pawn move or elimination. */
  quiet: number;
  /** Position hashes since the last irreversible change, for threefold repetition. */
  positions: number[];
  lastMove: { army: Army; from: number; to: number } | null;
  /** Points and eliminations, oldest first. */
  events: FourEvent[];
  outcome: FourOutcome | null;
}

/** Points for taking a live piece in FFA. A promoted queen is worth 1. */
const CAPTURE_POINTS: Record<Piece['type'], number> = { p: 1, n: 3, b: 5, r: 5, q: 9, k: 20 };
const MATE_POINTS = 20;
const SELF_STALEMATE_POINTS = 20;
/** Each player still in the game gets this on a draw, or when a walking king is stalemated. */
const SHARED_POINTS = 10;
/** The last player standing gets this for every other live (walking) king left on the board. */
const LIVE_KING_POINTS = 20;
const FIFTY_MOVES = 50;

const END_FOR: Record<Exclude<OutReason, 'empty'>, EndReason> = {
  checkmated: 'checkmate',
  stalemated: 'stalemate',
  'king-captured': 'king-captured',
  resigned: 'resign',
  timeout: 'timeout',
  abandoned: 'abandoned',
  claimed: 'claim',
};

export const teamOf = (army: Army): 'red-yellow' | 'blue-green' => (army === 'red' || army === 'yellow' ? 'red-yellow' : 'blue-green');

/**
 * A new game. In FFA, `empty` armies (seats nobody took, three players: 1v1v1) start with no pieces and
 * are skipped, so their corner of the board is simply open.
 */
export function newGame(variant: Variant, empty: readonly Army[] = []): FourGame {
  if (variant === 'teams' && empty.length > 0) throw new Error('Teams needs all four players');
  if (ARMIES.length - empty.length < 2) throw new Error('At least two armies have to play');
  const players = Object.fromEntries(
    ARMIES.map((army) => [
      army,
      empty.includes(army) ? { status: 'out', reason: 'empty', points: 0 } : { status: 'active', reason: null, points: 0 },
    ]),
  ) as Record<Army, PlayerState>;
  const game: FourGame = {
    variant,
    board: startBoard(empty),
    turn: ARMIES.find((army) => !empty.includes(army))!,
    players,
    castling: Object.fromEntries(ARMIES.map((army) => [army, empty.includes(army) ? [] : [...ROOK_STARTS[army]]])) as Record<
      Army,
      number[]
    >,
    enPassant: {},
    ply: 0,
    quiet: 0,
    positions: [],
    lastMove: null,
    events: [],
    outcome: null,
  };
  game.positions.push(positionHash(game));
  return game;
}

export function positionOf(game: FourGame): Position {
  return {
    board: game.board,
    status: statuses(game),
    teams: game.variant === 'teams',
    castling: game.castling,
    enPassant: game.enPassant,
  };
}

function statuses(game: FourGame): Record<Army, ArmyStatus> {
  return {
    red: game.players.red.status,
    blue: game.players.blue.status,
    yellow: game.players.yellow.status,
    green: game.players.green.status,
  };
}

export function isInCheck(game: FourGame, army: Army): boolean {
  return game.players[army].status !== 'out' && inCheck(positionOf(game), army);
}

/** The legal moves of the army to move, or none once the game is over. */
export function movesToPlay(game: FourGame): Move[] {
  return game.outcome ? [] : legalMoves(positionOf(game), game.turn);
}

/** The legal move of the army to move written as `uci` (e.g. "h2h4", "e7e8q"), or null. */
export function findMove(game: FourGame, uci: string): Move | null {
  return movesToPlay(game).find((move) => moveUci(move) === uci) ?? null;
}

export const activeArmies = (game: FourGame): Army[] => ARMIES.filter((army) => game.players[army].status === 'active');

/** Plays a legal move for the army to move. `random` drives walking kings that move afterwards. */
export function play(game: FourGame, move: Move, random: () => number): FourGame {
  if (game.outcome) throw new Error('The game is over');
  const g = draft(game);
  const mover = g.turn;
  applyMove(g, mover, move);
  if (!g.outcome) settle(g, nextArmy(g, mover), random);
  return g;
}

/**
 * A player stops playing. FFA: their army turns grey but the king keeps walking at random (chess.com's rule).
 * Teams: their team loses.
 */
export function resign(game: FourGame, army: Army, reason: 'resigned' | 'timeout' | 'abandoned', random: () => number): FourGame {
  if (game.outcome || game.players[army].status !== 'active') return game;
  const g = draft(game);
  if (g.variant === 'teams') {
    const winner = ARMIES.find((a) => teamOf(a) !== teamOf(army))!;
    g.outcome = { winners: [winner, partnerOf(winner)], reason: END_FOR[reason], draw: false, loser: army };
    return g;
  }
  leave(g, army, 'zombie', reason, null);
  settle(g, g.turn, random);
  return g;
}

/**
 * FFA with two players left: the leader may end the game when they'd still finish first after the other
 * player takes the points for every walking king, theirs included (chess.com's "claim win").
 */
export function canClaim(game: FourGame, army: Army): boolean {
  const active = activeArmies(game);
  if (game.variant !== 'ffa' || game.outcome || active.length !== 2 || !active.includes(army)) return false;
  const other = active.find((a) => a !== army)!;
  const walking = ARMIES.filter((a) => game.players[a].status === 'zombie' && kingSquare(game.board, a) !== null).length;
  const mine = game.players[army].points;
  return ARMIES.every((a) => {
    if (a === army) return true;
    const theirs = game.players[a].points + (a === other ? (walking + 1) * LIVE_KING_POINTS : 0);
    return mine > theirs;
  });
}

export function claim(game: FourGame, army: Army, random: () => number): FourGame {
  if (!canClaim(game, army)) return game;
  const g = draft(game);
  leave(g, army, 'zombie', 'claimed', null);
  settle(g, g.turn, random);
  return g;
}

/** Copies everything a transition mutates. */
function draft(game: FourGame): FourGame {
  return {
    ...game,
    board: game.board.slice(),
    players: {
      red: { ...game.players.red },
      blue: { ...game.players.blue },
      yellow: { ...game.players.yellow },
      green: { ...game.players.green },
    },
    castling: {
      red: [...game.castling.red],
      blue: [...game.castling.blue],
      yellow: [...game.castling.yellow],
      green: [...game.castling.green],
    },
    enPassant: { ...game.enPassant },
    positions: [...game.positions],
    events: [...game.events],
  };
}

function score(g: FourGame, army: Army, points: number, reason: ScoreReason, target: Army | null): void {
  if (points === 0 || g.variant !== 'ffa') return;
  g.players[army].points += points;
  g.events.push({ kind: 'score', ply: g.ply, army, points, reason, target });
}

function leave(g: FourGame, army: Army, status: 'zombie' | 'out', reason: OutReason, by: Army | null): void {
  g.players[army] = { ...g.players[army], status, reason: g.players[army].reason ?? reason };
  delete g.enPassant[army];
  g.events.push({ kind: 'out', ply: g.ply, army, reason, by });
  g.positions = [];
  g.quiet = 0;
}

function applyMove(g: FourGame, mover: Army, move: Move): void {
  const live = g.players[mover].status === 'active';
  const before = statuses(g);
  const moved = g.board[move.from]!;
  const { board, captured } = applyToBoard(g.board, move);
  g.board = board;
  g.ply += 1;
  g.lastMove = { army: mover, from: move.from, to: move.to };

  if (moved.type === 'k') g.castling[mover] = [];
  for (const army of ARMIES) g.castling[army] = g.castling[army].filter((s) => s !== move.from && s !== move.to);
  delete g.enPassant[mover];
  if (move.skipped !== undefined) g.enPassant[mover] = { square: move.skipped, pawn: move.to };

  const irreversible = moved.type === 'p' || captured !== null;
  g.quiet = irreversible ? 0 : g.quiet + 1;
  if (irreversible) g.positions = [];

  if (captured && isLive(before, captured)) {
    const victim = captured.army;
    if (live) score(g, mover, captured.promoted && captured.type === 'q' ? 1 : CAPTURE_POINTS[captured.type], 'capture', victim);
    if (captured.type === 'k') {
      if (g.variant === 'teams') {
        g.outcome = { winners: [mover, partnerOf(mover)], reason: 'king-captured', draw: false, loser: victim };
        return;
      }
      leave(g, victim, 'out', 'king-captured', mover);
    }
  }
  if (g.variant === 'teams') return;

  // Checking several kings at once scores; less when the checking move is a queen's. An active mover's pieces are all live.
  if (live) {
    const checking = (p: Piece) => p.army === mover;
    const checked = ARMIES.filter((army) => {
      if (army === mover || g.players[army].status === 'out') return false;
      const king = kingSquare(g.board, army);
      return king !== null && attacked(g.board, king, checking);
    }).length;
    const queen = g.board[move.to]?.type === 'q';
    if (checked === 2) score(g, mover, queen ? 1 : 5, 'double-check', null);
    if (checked >= 3) score(g, mover, queen ? 5 : 20, 'triple-check', null);
  }

  // FFA mates count at once, in turn order: each elimination can only lift checks on the others.
  for (let i = 1; i < ARMIES.length; i++) {
    const army = ARMIES[(ARMIES.indexOf(mover) + i) % ARMIES.length]!;
    if (g.players[army].status === 'out' || !isInCheck(g, army)) continue;
    if (legalMoves(positionOf(g), army).length > 0) continue;
    if (live) score(g, mover, MATE_POINTS, 'checkmate', army);
    leave(g, army, 'out', 'checkmated', mover);
  }
}

/** The next army after `army` that still moves (active or walking king). */
function nextArmy(g: FourGame, army: Army): Army {
  for (let i = 1; i <= ARMIES.length; i++) {
    const next = ARMIES[(ARMIES.indexOf(army) + i) % ARMIES.length]!;
    if (g.players[next].status !== 'out') return next;
  }
  return army;
}

/** Hands the move to `candidate` or the first army after it that can take it, resolving everything on the way. */
function settle(g: FourGame, candidate: Army, random: () => number): void {
  let army = candidate;
  for (;;) {
    if (g.outcome) return;
    if (g.variant === 'ffa' && activeArmies(g).length <= 1) {
      finishFfa(g);
      return;
    }
    const player = g.players[army];
    if (player.status === 'out') {
      army = nextArmy(g, army);
      continue;
    }
    const previous = g.turn;
    g.turn = army;
    const moves = legalMoves(positionOf(g), army);
    if (moves.length === 0) {
      const checked = isInCheck(g, army);
      if (g.variant === 'teams') {
        const enemy = ARMIES.find((a) => teamOf(a) !== teamOf(army))!;
        g.outcome = checked
          ? { winners: [enemy, partnerOf(enemy)], reason: 'checkmate', draw: false, loser: army }
          : { winners: [], reason: 'stalemate', draw: true, loser: army };
        return;
      }
      if (checked) {
        if (g.players[previous].status === 'active') score(g, previous, MATE_POINTS, 'checkmate', army);
        leave(g, army, 'out', 'checkmated', previous);
      } else if (player.status === 'active') {
        score(g, army, SELF_STALEMATE_POINTS, 'stalemate', army);
        leave(g, army, 'out', 'stalemated', null);
      } else {
        for (const other of activeArmies(g)) score(g, other, SHARED_POINTS, 'stalemate', army);
        leave(g, army, 'out', 'stalemated', null);
      }
      army = nextArmy(g, army);
      continue;
    }
    const draw = drawReason(g);
    if (draw) {
      finishDraw(g, draw);
      return;
    }
    if (player.status === 'active') return;
    applyMove(g, army, moves[Math.floor(random() * moves.length)]!);
    army = nextArmy(g, army);
  }
}

/** Records the position with `g.turn` to move and says whether the game is drawn. */
function drawReason(g: FourGame): 'threefold' | 'fifty-move' | 'insufficient' | null {
  const hash = positionHash(g);
  g.positions.push(hash);
  if (g.positions.filter((h) => h === hash).length >= 3) return 'threefold';
  const moving = ARMIES.filter((a) => g.players[a].status !== 'out').length;
  if (g.quiet >= FIFTY_MOVES * moving) return 'fifty-move';
  const status = statuses(g);
  const force = g.board.filter((p): p is Piece => !!p && p.type !== 'k' && isLive(status, p));
  if (force.length === 0 || (force.length === 1 && (force[0]!.type === 'n' || force[0]!.type === 'b'))) return 'insufficient';
  return null;
}

function finishDraw(g: FourGame, reason: 'threefold' | 'fifty-move' | 'insufficient'): void {
  if (g.variant === 'teams') {
    g.outcome = { winners: [], reason, draw: true, loser: null };
    return;
  }
  for (const army of activeArmies(g)) score(g, army, SHARED_POINTS, 'draw', null);
  g.outcome = rankByPoints(g, reason, null);
}

function finishFfa(g: FourGame): void {
  const [last] = activeArmies(g);
  if (last) {
    const walking = ARMIES.filter((a) => g.players[a].status === 'zombie' && kingSquare(g.board, a) !== null).length;
    score(g, last, walking * LIVE_KING_POINTS, 'last-standing', null);
  }
  const lastOut = g.events.findLast((e) => e.kind === 'out');
  const reason = lastOut && lastOut.reason !== 'empty' ? END_FOR[lastOut.reason] : 'checkmate';
  const loser = lastOut && lastOut.reason !== 'empty' && lastOut.reason !== 'claimed' ? lastOut.army : null;
  g.outcome = rankByPoints(g, reason, loser);
}

/** FFA winners: every player tied on the most points. Empty seats never win. */
function rankByPoints(g: FourGame, reason: EndReason, loser: Army | null): FourOutcome {
  const players = ARMIES.filter((a) => g.players[a].reason !== 'empty');
  const best = Math.max(...players.map((a) => g.players[a].points));
  const winners = players.filter((a) => g.players[a].points === best);
  return { winners, reason, draw: winners.length === players.length, loser };
}

/** FNV-1a over everything that makes two positions the same: pieces, turn, statuses, castling, en passant. */
function positionHash(g: FourGame): number {
  let key = `${g.turn}|`;
  for (const army of ARMIES) key += `${g.players[army].status[0]}${g.castling[army].join(',')}:${g.enPassant[army]?.square ?? ''};`;
  g.board.forEach((p, s) => {
    if (p) key += `${s}${p.army[0]}${p.type}`;
  });
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 0x01000193) >>> 0;
  return hash;
}
