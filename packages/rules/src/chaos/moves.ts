import { type ChaosConfig, type ChaosVariant, shapeOf, usesCheck } from './config';
import { type ArmyId, absolute, depthOf, type Geometry, geometryOf, laneOf, squareAt, step, type Vec, wrapStep } from './geometry';
import { DRAUGHTS_JUMPS, GUEST_KINDS, isPawnLike, PIECE_KINDS, PIECES, type Piece, type PieceKind, pocketKind } from './pieces';
import { activeArmies, armyState, kingSquares, type Position } from './position';

/**
 * A move. Board moves have `from` and `to`; drops have `from` -1 and `drop`. Castling moves the
 * king to `to` and the rook as in `castle`. A draughts jump lists every landing square in `path`
 * (the last is `to`) and every jumped piece in `captures`.
 */
export interface ChaosMove {
  from: number;
  to: number;
  drop?: PieceKind;
  promotion?: PieceKind;
  /** Squares whose pieces this move takes, before any explosion: `to`, the en passant pawn, or jumped pieces. */
  captures?: number[];
  /** Draughts chains: every landing square in order. */
  path?: number[];
  castle?: { rook: number; rookTo: number };
  /** Double pawn step from the pawn rank: the skipped square, open to en passant on the next turn. */
  skipped?: number;
}

const KIND_BIT = Object.fromEntries(PIECE_KINDS.map((kind, i) => [kind, 1 << i])) as Record<PieceKind, number>;

/** Attackers of one kind group that share a vector, so one walk along it checks them all. */
interface Group {
  dx: number;
  dy: number;
  mask: number;
}

type Compiled = { type: 'leap' | 'ride' | 'wrap' | 'hop'; vectors: Vec[] } | { type: 'pawn' } | { type: 'draughts'; steps: Vec[] };

interface CompiledArmy {
  id: ArmyId;
  forward: Vec;
  pawnCaptures: Vec[];
  movement: Record<PieceKind, Compiled[]>;
  leaps: Group[];
  rides: Group[];
  wraps: Group[];
  hops: Group[];
  draughts: boolean;
}

/** A config compiled for move generation. Build it with `rulesOf`. */
export interface Rules {
  readonly config: ChaosConfig;
  readonly geo: Geometry;
  readonly variant: ChaosVariant;
  /** Moves may not leave your king attacked; false with Fog, in free-for-all and in Antichess. */
  readonly check: boolean;
  readonly atomic: boolean;
  /** Pawn promotion choices. */
  readonly promotions: readonly PieceKind[];
  readonly armies: Readonly<Partial<Record<ArmyId, CompiledArmy>>>;
}

function compileArmy(army: ArmyId, kinds: readonly PieceKind[]): CompiledArmy {
  const groups = {
    leaps: new Map<string, Group>(),
    rides: new Map<string, Group>(),
    wraps: new Map<string, Group>(),
    hops: new Map<string, Group>(),
  };
  const add = (bucket: keyof typeof groups, [dx, dy]: Vec, kind: PieceKind) => {
    const key = `${dx},${dy}`;
    const group = groups[bucket].get(key) ?? { dx, dy, mask: 0 };
    group.mask |= KIND_BIT[kind];
    groups[bucket].set(key, group);
  };
  const pawnCaptures: Vec[] = [absolute(army, [1, 1]), absolute(army, [-1, 1])];
  const movement = {} as Record<PieceKind, Compiled[]>;
  let draughts = false;
  for (const kind of PIECE_KINDS) {
    movement[kind] = PIECES[kind].movement.map((m): Compiled => {
      switch (m.type) {
        case 'pawn':
          return { type: 'pawn' };
        case 'draughts':
          return { type: 'draughts', steps: m.steps.map((v) => absolute(army, v)) };
        case 'ride':
          return { type: m.wrap ? 'wrap' : 'ride', vectors: m.vectors.map((v) => absolute(army, v)) };
        default:
          return { type: m.type, vectors: m.vectors.map((v) => absolute(army, v)) };
      }
    });
    if (!kinds.includes(kind)) continue;
    for (const m of movement[kind]) {
      if (m.type === 'pawn') for (const v of pawnCaptures) add('leaps', v, kind);
      else if (m.type === 'draughts') draughts = true;
      else
        for (const v of m.vectors)
          add(m.type === 'leap' ? 'leaps' : m.type === 'ride' ? 'rides' : m.type === 'wrap' ? 'wraps' : 'hops', v, kind);
    }
  }
  return {
    id: army,
    forward: absolute(army, [0, 1]),
    pawnCaptures,
    movement,
    leaps: [...groups.leaps.values()],
    rides: [...groups.rides.values()],
    wraps: [...groups.wraps.values()],
    hops: [...groups.hops.values()],
    draughts,
  };
}

const RULES = new WeakMap<ChaosConfig, Rules>();

/** Compiles (and caches per config object) everything move generation needs. */
export function rulesOf(config: ChaosConfig): Rules {
  const cached = RULES.get(config);
  if (cached) return cached;
  const kinds: PieceKind[] = ['p', 'n', 'b', 'r', 'q', 'k', ...(config.guests ? GUEST_KINDS : [])];
  const promotions: PieceKind[] =
    config.format === 'ffa' ? ['q'] : config.variant === 'antichess' ? ['q', 'r', 'b', 'n', 'k'] : ['q', 'r', 'b', 'n'];
  const rules: Rules = {
    config,
    geo: geometryOf(shapeOf(config)),
    variant: config.variant,
    check: usesCheck(config),
    atomic: config.variant === 'atomic',
    promotions,
    armies: Object.fromEntries(config.armies.map((army) => [army, compileArmy(army, kinds)])),
  };
  RULES.set(config, rules);
  return rules;
}

type Board = readonly (Piece | null)[];

/**
 * Calls `visit` for every draughts jump sequence from `from`: each prefix of a chain is its own
 * move. Jumped pieces leave the board at once, so a chain never takes a piece twice. In Atomic the
 * first capture explodes the jumper, so there are no chains.
 */
function draughtsJumps(r: Rules, board: Board, from: number, piece: Piece, visit: (path: number[], captured: number[]) => void): void {
  const work = board.slice();
  const walk = (at: number, path: number[], captured: number[]) => {
    for (const [dx, dy] of DRAUGHTS_JUMPS) {
      const over = step(r.geo, at, dx, dy);
      if (over < 0) continue;
      const victim = work[over];
      if (!victim || victim.army === piece.army) continue;
      const land = step(r.geo, over, dx, dy);
      if (land < 0 || work[land]) continue;
      work[over] = null;
      work[at] = null;
      work[land] = piece;
      const nextPath = [...path, land];
      const nextCaptured = [...captured, over];
      visit(nextPath, nextCaptured);
      if (!r.atomic) walk(land, nextPath, nextCaptured);
      work[land] = null;
      work[at] = piece;
      work[over] = victim;
    }
  };
  walk(from, [], []);
}

/** Whether any piece of `attacker` could take a piece standing on `square`. */
export function attackedBy(r: Rules, board: Board, square: number, attacker: ArmyId): boolean {
  const a = r.armies[attacker];
  if (!a) return false;
  const { geo } = r;
  const owns = (sq: number, mask: number) => {
    const p = board[sq];
    return !!p && p.army === attacker && (mask & KIND_BIT[p.kind]) !== 0;
  };
  for (const g of a.leaps) {
    const from = step(geo, square, -g.dx, -g.dy);
    if (from >= 0 && owns(from, g.mask)) return true;
  }
  for (const g of a.rides) {
    let sq = step(geo, square, -g.dx, -g.dy);
    while (sq >= 0 && !board[sq]) sq = step(geo, sq, -g.dx, -g.dy);
    if (sq >= 0 && owns(sq, g.mask)) return true;
  }
  for (const g of a.wraps) {
    let sq = wrapStep(geo, square, -g.dx, -g.dy);
    while (sq !== square && !board[sq]) sq = wrapStep(geo, sq, -g.dx, -g.dy);
    if (sq !== square && owns(sq, g.mask)) return true;
  }
  for (const g of a.hops) {
    let sq = step(geo, square, -g.dx, -g.dy);
    while (sq >= 0 && !board[sq]) sq = step(geo, sq, -g.dx, -g.dy);
    if (sq < 0) continue;
    sq = step(geo, sq, -g.dx, -g.dy);
    while (sq >= 0 && !board[sq]) sq = step(geo, sq, -g.dx, -g.dy);
    if (sq >= 0 && owns(sq, g.mask)) return true;
  }
  if (a.draughts) {
    for (const from of geo.squares) {
      const p = board[from];
      if (!p || p.army !== attacker || (p.kind !== 'm' && p.kind !== 'd')) continue;
      let hit = false;
      draughtsJumps(r, board, from, p, (_, captured) => {
        if (captured.includes(square)) hit = true;
      });
      if (hit) return true;
    }
  }
  return false;
}

const adjacent = (geo: Geometry, a: number, b: number) =>
  a !== b && Math.abs((a % geo.width) - (b % geo.width)) <= 1 && Math.abs(Math.floor(a / geo.width) - Math.floor(b / geo.width)) <= 1;

/**
 * Whether a king of yours on `square` would be attacked. In Atomic an enemy whose king stands next
 * to that square can't attack it: taking it would blow up their own king too.
 */
export function kingAttacked(r: Rules, board: Board, square: number, enemies: readonly ArmyId[]): boolean {
  for (const enemy of enemies) {
    if (r.atomic) {
      const kings = kingSquares(r.geo, board, enemy);
      if (kings.length === 0 || kings.some((k) => adjacent(r.geo, k, square))) continue;
    }
    if (attackedBy(r, board, square, enemy)) return true;
  }
  return false;
}

export const enemiesOf = (pos: Position, army: ArmyId): ArmyId[] => activeArmies(pos).filter((a) => a !== army);

/** What a move does to the board: the new board, the pieces it took, and those an explosion removed. */
export interface Applied {
  board: (Piece | null)[];
  captured: Piece[];
  exploded: Piece[];
}

export function applyToBoard(r: Rules, board: Board, move: ChaosMove, army: ArmyId): Applied {
  const next = board.slice();
  const captured: Piece[] = [];
  const exploded: Piece[] = [];
  if (move.drop) {
    next[move.to] = { army, kind: move.drop };
    return { board: next, captured, exploded };
  }
  if (move.castle) {
    const king = next[move.from]!;
    const rook = next[move.castle.rook]!;
    next[move.from] = null;
    next[move.castle.rook] = null;
    next[move.to] = king;
    next[move.castle.rookTo] = rook;
    return { board: next, captured, exploded };
  }
  const piece = next[move.from]!;
  next[move.from] = null;
  for (const sq of move.captures ?? []) {
    captured.push(next[sq]!);
    next[sq] = null;
  }
  next[move.to] = move.promotion ? { army: piece.army, kind: move.promotion, promoted: true } : piece;
  if (r.atomic && captured.length > 0) {
    exploded.push(next[move.to]!);
    next[move.to] = null;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const sq = step(r.geo, move.to, dx, dy);
        const victim = sq >= 0 ? next[sq] : null;
        if (!victim || victim.kind === 'p') continue;
        exploded.push(victim);
        next[sq] = null;
      }
    }
  }
  return { board: next, captured, exploded };
}

function castles(r: Rules, pos: Position, army: ArmyId, king: number, out: ChaosMove[]): void {
  const rights = armyState(pos, army).castling;
  if (rights.length === 0 || depthOf(army, king) !== 0) return;
  const { board } = pos;
  const enemies = enemiesOf(pos, army);
  let inCheck: boolean | undefined;
  const kingLane = laneOf(army, king);
  for (const rook of rights) {
    const piece = board[rook];
    if (piece?.army !== army || piece.kind !== 'r') continue;
    const rookLane = laneOf(army, rook);
    const far = rookLane > kingLane;
    const kingToLane = far ? 6 : 2;
    const rookToLane = far ? 5 : 3;
    const lo = Math.min(kingLane, kingToLane, rookLane, rookToLane);
    const hi = Math.max(kingLane, kingToLane, rookLane, rookToLane);
    let clear = true;
    for (let lane = lo; lane <= hi && clear; lane++) {
      const inKingPath = lane >= Math.min(kingLane, kingToLane) && lane <= Math.max(kingLane, kingToLane);
      const inRookPath = lane >= Math.min(rookLane, rookToLane) && lane <= Math.max(rookLane, rookToLane);
      const sq = squareAt(army, lane, 0);
      if ((inKingPath || inRookPath) && sq !== king && sq !== rook && board[sq]) clear = false;
    }
    if (!clear) continue;
    if (r.check) {
      inCheck ??= kingAttacked(r, board, king, enemies);
      if (inCheck) return;
      const without = board.slice();
      without[king] = null;
      const dir = Math.sign(kingToLane - kingLane);
      let safe = true;
      for (let lane = kingLane + dir; lane !== kingToLane && dir !== 0; lane += dir) {
        if (kingAttacked(r, without, squareAt(army, lane, 0), enemies)) safe = false;
      }
      if (!safe) continue;
    }
    out.push({ from: king, to: squareAt(army, kingToLane, 0), castle: { rook, rookTo: squareAt(army, rookToLane, 0) } });
  }
}

/** Moves of one piece by its movement rules, ignoring check, forced captures and drops. */
function pieceMoves(r: Rules, pos: Position, from: number, piece: Piece, out: ChaosMove[]): void {
  const { geo } = r;
  const { board } = pos;
  const army = piece.army as ArmyId;
  const a = r.armies[army]!;
  const enemy = (sq: number) => {
    const p = board[sq];
    return !!p && p.army !== army;
  };
  for (const m of a.movement[piece.kind]) {
    switch (m.type) {
      case 'leap':
        for (const [dx, dy] of m.vectors) {
          const to = step(geo, from, dx, dy);
          if (to < 0) continue;
          if (!board[to]) out.push({ from, to });
          else if (enemy(to)) out.push({ from, to, captures: [to] });
        }
        break;
      case 'ride':
        for (const [dx, dy] of m.vectors) {
          let to = step(geo, from, dx, dy);
          while (to >= 0 && !board[to]) {
            out.push({ from, to });
            to = step(geo, to, dx, dy);
          }
          if (to >= 0 && enemy(to)) out.push({ from, to, captures: [to] });
        }
        break;
      case 'wrap': {
        // Both sideways rays can reach the same square around the far edge; list it once.
        const seen = new Set<number>();
        for (const [dx, dy] of m.vectors) {
          let to = wrapStep(geo, from, dx, dy);
          while (to !== from && !board[to]) {
            if (!seen.has(to)) out.push({ from, to });
            seen.add(to);
            to = wrapStep(geo, to, dx, dy);
          }
          if (to !== from && enemy(to) && !seen.has(to)) {
            seen.add(to);
            out.push({ from, to, captures: [to] });
          }
        }
        break;
      }
      case 'hop':
        for (const [dx, dy] of m.vectors) {
          let to = step(geo, from, dx, dy);
          while (to >= 0 && !board[to]) {
            out.push({ from, to });
            to = step(geo, to, dx, dy);
          }
          if (to < 0) continue;
          to = step(geo, to, dx, dy);
          while (to >= 0 && !board[to]) to = step(geo, to, dx, dy);
          if (to >= 0 && enemy(to)) out.push({ from, to, captures: [to] });
        }
        break;
      case 'pawn': {
        const depth = depthOf(army, from);
        const push = (move: ChaosMove) => {
          if (depthOf(army, move.to) === geo.promotionDepth) for (const promotion of r.promotions) out.push({ ...move, promotion });
          else out.push(move);
        };
        const [fx, fy] = a.forward;
        const one = step(geo, from, fx, fy);
        if (one >= 0 && !board[one]) {
          push({ from, to: one });
          const two = depth <= 1 ? step(geo, one, fx, fy) : -1;
          if (two >= 0 && !board[two]) out.push(depth === 1 ? { from, to: two, skipped: one } : { from, to: two });
        }
        for (const [dx, dy] of a.pawnCaptures) {
          const to = step(geo, from, dx, dy);
          if (to < 0) continue;
          if (board[to]) {
            if (enemy(to)) push({ from, to, captures: [to] });
          } else if (pos.ep && pos.ep.square === to && pos.ep.army !== army) {
            const victim = board[pos.ep.pawn];
            if (victim?.army === pos.ep.army && victim.kind === 'p') push({ from, to, captures: [pos.ep.pawn] });
          }
        }
        break;
      }
      case 'draughts': {
        const promote = (to: number) => piece.kind === 'm' && depthOf(army, to) >= geo.promotionDepth;
        for (const [dx, dy] of m.steps) {
          const to = step(geo, from, dx, dy);
          if (to >= 0 && !board[to]) out.push(promote(to) ? { from, to, promotion: 'd' } : { from, to });
        }
        draughtsJumps(r, board, from, piece, (path, captured) => {
          const to = path[path.length - 1]!;
          out.push(promote(to) ? { from, to, path, captures: captured, promotion: 'd' } : { from, to, path, captures: captured });
        });
        break;
      }
    }
  }
  if (piece.kind === 'k') castles(r, pos, army, from, out);
}

/** Moves for `army` by movement rules only (no check, no forced capture). Drops included unless `drops` is false. */
export function pseudoMoves(r: Rules, pos: Position, army: ArmyId, drops = true): ChaosMove[] {
  const out: ChaosMove[] = [];
  for (const sq of r.geo.squares) {
    const piece = pos.board[sq];
    if (piece && piece.army === army) pieceMoves(r, pos, sq, piece, out);
  }
  if (drops && r.variant === 'crazyhouse') {
    const pocket = armyState(pos, army).pocket;
    for (const kind of PIECE_KINDS) {
      if (!pocket[kind]) continue;
      for (const sq of r.geo.squares) {
        if (pos.board[sq]) continue;
        const depth = depthOf(army, sq);
        if (isPawnLike(kind) && (depth === 0 || depth >= r.geo.promotionDepth)) continue;
        out.push({ from: -1, to: sq, drop: kind });
      }
    }
  }
  return out;
}

const hasPieces = (pos: Position, army: ArmyId) => pos.board.some((p) => p?.army === army);

/** True when the variant has already decided the game, so nobody may move. */
export function isVariantOver(r: Rules, pos: Position): boolean {
  if (activeArmies(pos).length < 2) return true;
  switch (r.variant) {
    case 'koth':
      return r.geo.hill.some((sq) => pos.board[sq]?.kind === 'k');
    case 'threeCheck':
      return pos.armies.some((a) => a.checks >= 3);
    case 'horde':
      return pos.armies.some((a) => !hasPieces(pos, a.id));
    case 'antichess':
      return !hasPieces(pos, pos.turn);
    default:
      return false;
  }
}

/** Every legal move for the side to move. */
export function legalMovesAt(r: Rules, pos: Position): ChaosMove[] {
  if (isVariantOver(r, pos)) return [];
  const army = pos.turn;
  let moves = pseudoMoves(r, pos, army);
  const kings = kingSquares(r.geo, pos.board, army);
  if (armyState(pos, army).royal && kings.length > 0 && (r.check || r.atomic)) {
    const enemies = enemiesOf(pos, army);
    const inCheck = r.check && kings.some((k) => kingAttacked(r, pos.board, k, enemies));
    moves = moves.filter((move) => {
      // A drop can't uncover your king, so it only matters when you are already in check.
      if (move.drop && !inCheck) return true;
      const after = applyToBoard(r, pos.board, move, army).board;
      const mine = kings.map((k) => (k === move.from ? move.to : k));
      if (mine.some((k) => after[k]?.army !== army || after[k]?.kind !== 'k')) return false;
      if (!r.check) return true;
      if (r.atomic && enemies.some((e) => kingSquares(r.geo, after, e).length === 0)) return true;
      return !mine.some((k) => kingAttacked(r, after, k, enemies));
    });
  }
  if (r.variant === 'antichess' && moves.some((move) => move.captures)) moves = moves.filter((move) => move.captures);
  return moves;
}

/** Plays a move on a position: the board, pockets, castling, en passant, counters, knock-outs and the next turn. */
export function advance(r: Rules, pos: Position, move: ChaosMove): Position {
  const army = pos.turn;
  const { board, captured, exploded } = applyToBoard(r, pos.board, move, army);
  const mover = move.drop ? null : pos.board[move.from]!;
  const touched = new Set<number>([move.from, move.to, ...(move.captures ?? [])]);
  if (move.castle) touched.add(move.castle.rook);
  if (exploded.length > 0) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) touched.add(step(r.geo, move.to, dx, dy));
  const armies = pos.armies.map((state) => {
    const next = { ...state };
    if (state.castling.length > 0) {
      next.castling = state.id === army && mover?.kind === 'k' ? [] : state.castling.filter((sq) => !touched.has(sq));
    }
    if (state.id === army) {
      if (move.drop) next.pocket = { ...state.pocket, [move.drop]: (state.pocket[move.drop] ?? 0) - 1 };
      else if (r.variant === 'crazyhouse' && captured.length > 0) {
        next.pocket = { ...state.pocket };
        for (const piece of captured) {
          const kind = pocketKind(piece);
          next.pocket[kind] = (next.pocket[kind] ?? 0) + 1;
        }
      }
    }
    return next;
  });
  const ply = pos.ply + 1;
  for (const state of armies) {
    if (state.out || !state.royal || state.id === army || board.some((p) => p?.army === state.id && p.kind === 'k')) continue;
    state.out = { reason: exploded.some((p) => p.army === state.id && p.kind === 'k') ? 'exploded' : 'kingCaptured', ply };
    if (r.config.format === 'ffa') turnToStones(board, state.id);
  }
  if (r.variant === 'threeCheck') {
    const me = armies.find((s) => s.id === army)!;
    const checked = armies.some(
      (s) => !s.out && s.id !== army && kingSquares(r.geo, board, s.id).some((k) => attackedBy(r, board, k, army)),
    );
    if (checked) me.checks++;
  }
  const irreversible = captured.length > 0 || (mover !== null && isPawnLike(mover.kind)) || move.drop === 'p';
  return {
    board,
    armies,
    turn: nextTurn(armies, army),
    ep: move.skipped !== undefined ? { square: move.skipped, pawn: move.to, army } : null,
    halfmove: irreversible ? 0 : pos.halfmove + 1,
    ply,
  };
}

/** A knocked-out army's pieces stay as grey stones. */
export function turnToStones(board: (Piece | null)[], army: ArmyId): void {
  for (let sq = 0; sq < board.length; sq++) {
    const p = board[sq];
    if (p?.army === army) board[sq] = p.promoted ? { army: 'grey', kind: p.kind, promoted: true } : { army: 'grey', kind: p.kind };
  }
}

/** The next army clockwise that is still playing (the mover itself when nobody else is). */
export function nextTurn(armies: readonly { id: ArmyId; out: unknown }[], after: ArmyId): ArmyId {
  const i = armies.findIndex((a) => a.id === after);
  for (let k = 1; k <= armies.length; k++) {
    const candidate = armies[(i + k) % armies.length]!;
    if (!candidate.out) return candidate.id;
  }
  return after;
}

/** Counts leaf positions `depth` plies ahead; the standard test of a move generator. */
export function perftAt(r: Rules, pos: Position, depth: number): number {
  if (depth <= 0) return 1;
  const moves = legalMovesAt(r, pos);
  if (depth === 1) return moves.length;
  let nodes = 0;
  for (const move of moves) nodes += perftAt(r, advance(r, pos, move), depth - 1);
  return nodes;
}
