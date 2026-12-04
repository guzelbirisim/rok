/**
 * Exact 3-piece endgame tables, built by retrograde analysis (spec, Endgames): king and queen, king and
 * rook, and king and pawn against a lone king. The strong side is always White here; `probe.ts` mirrors
 * positions where Black has the piece.
 *
 * One byte per position and side to move: 0 when White doesn't win (a draw, or an illegal position),
 * otherwise 1 + the distance in plies. For KQK and KRK that's the distance to mate; for KPK it's the
 * distance to a safe promotion (the promoting move counts as one ply, "safe" meaning the new queen or
 * rook still wins). 2^19 entries per table, 512 KiB each.
 */

export type TableMaterial = 'KQK' | 'KRK' | 'KPK';

export interface EndgameTable {
  material: TableMaterial;
  data: Uint8Array;
}

export interface EndgameTables {
  KQK: EndgameTable;
  KRK: EndgameTable;
  KPK: EndgameTable;
}

/** Squares are 0 to 63, a1 = 0, h8 = 63. */
export const fileOf = (sq: number) => sq & 7;
export const rankOf = (sq: number) => sq >> 3;

const SIZE = 1 << 19;
const BLACK = 1 << 18;

/** Index of a position: side to move (0 White, 1 Black), white king, white piece, black king. */
export const tableIndex = (blackToMove: boolean, wk: number, piece: number, bk: number) =>
  (blackToMove ? BLACK : 0) | (wk << 12) | (piece << 6) | bk;

const KING_STEPS: number[][] = [];
for (let sq = 0; sq < 64; sq++) {
  const steps: number[] = [];
  for (let df = -1; df <= 1; df++)
    for (let dr = -1; dr <= 1; dr++) {
      const f = fileOf(sq) + df;
      const r = rankOf(sq) + dr;
      if ((df || dr) && f >= 0 && f < 8 && r >= 0 && r < 8) steps.push(r * 8 + f);
    }
  KING_STEPS.push(steps);
}
export const kingSteps = (sq: number): readonly number[] => KING_STEPS[sq] as number[];

export const adjacent = (a: number, b: number) => Math.max(Math.abs(fileOf(a) - fileOf(b)), Math.abs(rankOf(a) - rankOf(b))) <= 1;

const ROOK_DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;
const QUEEN_DIRS = [...ROOK_DIRS, [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

const dirsOf = (m: TableMaterial) => (m === 'KQK' ? QUEEN_DIRS : ROOK_DIRS);

/** Squares a slider on `from` reaches along `dirs`, stopping before `blocker` (the white king). */
function rays(from: number, dirs: readonly (readonly [number, number])[], blocker: number): number[] {
  const out: number[] = [];
  for (const [df, dr] of dirs) {
    let f = fileOf(from) + df;
    let r = rankOf(from) + dr;
    while (f >= 0 && f < 8 && r >= 0 && r < 8) {
      const sq = r * 8 + f;
      if (sq === blocker) break;
      out.push(sq);
      f += df;
      r += dr;
    }
  }
  return out;
}

/** Whether White's piece on `piece` attacks `target`, with only the white king able to block. */
export function pieceAttacks(m: TableMaterial, piece: number, wk: number, target: number): boolean {
  if (m === 'KPK') {
    if (rankOf(target) !== rankOf(piece) + 1) return false;
    return Math.abs(fileOf(target) - fileOf(piece)) === 1;
  }
  const df = Math.sign(fileOf(target) - fileOf(piece));
  const dr = Math.sign(rankOf(target) - rankOf(piece));
  const straight = fileOf(target) === fileOf(piece) || rankOf(target) === rankOf(piece);
  const diagonal = Math.abs(fileOf(target) - fileOf(piece)) === Math.abs(rankOf(target) - rankOf(piece));
  if (piece === target || !(straight || (m === 'KQK' && diagonal))) return false;
  for (let sq = piece + dr * 8 + df; sq !== target; sq += dr * 8 + df) if (sq === wk) return false;
  return true;
}

/** A position that could occur: three different squares, kings apart, no pawn on the first or last rank, and the side not to move not in check. */
export function legalPosition(m: TableMaterial, blackToMove: boolean, wk: number, piece: number, bk: number): boolean {
  if (wk === piece || wk === bk || piece === bk || adjacent(wk, bk)) return false;
  if (m === 'KPK' && (rankOf(piece) === 0 || rankOf(piece) === 7)) return false;
  return blackToMove || !pieceAttacks(m, piece, wk, bk);
}

/** Black king moves from a Black-to-move position, as target squares. A capture of the piece is included (it ends the table). */
export function blackKingMoves(m: TableMaterial, wk: number, piece: number, bk: number): number[] {
  const out: number[] = [];
  for (const to of kingSteps(bk)) {
    if (to === wk || adjacent(to, wk)) continue;
    if (to !== piece && pieceAttacks(m, piece, wk, to)) continue;
    out.push(to);
  }
  return out;
}

/** White's non-king moves as target squares (pawn: one or two steps; a target on rank 8 is a promotion). */
export function whitePieceMoves(m: TableMaterial, wk: number, piece: number, bk: number): number[] {
  if (m !== 'KPK') return rays(piece, dirsOf(m), wk).filter((sq) => sq !== bk && !raysPastKing(piece, sq, bk));
  const out: number[] = [];
  const one = piece + 8;
  if (one !== wk && one !== bk) {
    out.push(one);
    const two = piece + 16;
    if (rankOf(piece) === 1 && two !== wk && two !== bk) out.push(two);
  }
  return out;
}

/** True when `bk` stands strictly between `from` and `to` on a line (the slider can't pass it). */
function raysPastKing(from: number, to: number, bk: number): boolean {
  const df = Math.sign(fileOf(to) - fileOf(from));
  const dr = Math.sign(rankOf(to) - rankOf(from));
  for (let sq = from + dr * 8 + df; sq !== to; sq += dr * 8 + df) if (sq === bk) return true;
  return false;
}

/** White king moves as target squares. */
export function whiteKingMoves(wk: number, piece: number, bk: number): number[] {
  return kingSteps(wk).filter((to) => to !== piece && !adjacent(to, bk));
}

/**
 * Builds one table. KPK needs the KQK and KRK tables to judge promotions (a rook promotion counts too,
 * since a few positions only win that way).
 */
export function buildTable(m: TableMaterial, deps?: { KQK: EndgameTable; KRK: EndgameTable }): EndgameTable {
  if (m === 'KPK' && !deps) throw new Error('KPK needs the KQK and KRK tables');
  const data = new Uint8Array(SIZE);
  const count = new Uint8Array(SIZE >> 1);
  const queue = new Int32Array(SIZE);
  let tail = 0;
  const win = (i: number, dist: number) => {
    data[i] = dist + 1;
    queue[tail++] = i;
  };

  for (let wk = 0; wk < 64; wk++)
    for (let piece = 0; piece < 64; piece++)
      for (let bk = 0; bk < 64; bk++) {
        if (legalPosition(m, true, wk, piece, bk)) {
          const moves = blackKingMoves(m, wk, piece, bk).length;
          count[tableIndex(false, wk, piece, bk)] = moves;
          // Checkmate: mated now, distance 0.
          if (moves === 0 && pieceAttacks(m, piece, wk, bk)) win(tableIndex(true, wk, piece, bk), 0);
        }
        // A promotion that keeps the win ends KPK in one ply.
        if (m === 'KPK' && deps && rankOf(piece) === 6 && legalPosition(m, false, wk, piece, bk)) {
          const to = piece + 8;
          if (to !== wk && to !== bk) {
            const child = tableIndex(true, wk, to, bk);
            if ((deps.KQK.data[child] ?? 0) > 0 || (deps.KRK.data[child] ?? 0) > 0) win(tableIndex(false, wk, piece, bk), 1);
          }
        }
      }

  // Breadth first, so distances come out in order: a White position wins at its nearest won child,
  // a Black position loses once its last (so farthest) child is known to be lost.
  for (let head = 0; head < tail; head++) {
    const i = queue[head] as number;
    const dist = (data[i] as number) - 1;
    const bk = i & 63;
    const piece = (i >> 6) & 63;
    const wk = (i >> 12) & 63;
    if (i & BLACK) {
      // Undo a White move.
      const froms: [number, number][] = [];
      for (const from of kingSteps(wk)) if (from !== piece && from !== bk && !adjacent(from, bk)) froms.push([from, piece]);
      if (m === 'KPK') {
        const one = piece - 8;
        if (rankOf(one) >= 1 && one !== wk && one !== bk) {
          froms.push([wk, one]);
          const two = piece - 16;
          if (rankOf(piece) === 3 && two !== wk && two !== bk) froms.push([wk, two]);
        }
      } else for (const from of rays(piece, dirsOf(m), wk)) if (from !== bk && !raysPastKing(piece, from, bk)) froms.push([wk, from]);
      for (const [w, p] of froms) {
        const prev = tableIndex(false, w, p, bk);
        if (data[prev] === 0 && legalPosition(m, false, w, p, bk)) win(prev, dist + 1);
      }
    } else {
      // Undo a Black king move: the predecessor loses once all its moves are known to lose.
      for (const from of kingSteps(bk)) {
        if (from === wk || from === piece || adjacent(from, wk)) continue;
        const prev = tableIndex(true, wk, piece, from);
        if (data[prev] !== 0) continue;
        const left = (count[prev & (BLACK - 1)] as number) - 1;
        count[prev & (BLACK - 1)] = left;
        if (left === 0) win(prev, dist + 1);
      }
    }
  }
  return { material: m, data };
}

/** All three tables (about 1.5 MB). Takes a second or so; build once and keep. */
export function buildTables(): EndgameTables {
  const KQK = buildTable('KQK');
  const KRK = buildTable('KRK');
  return { KQK, KRK, KPK: buildTable('KPK', { KQK, KRK }) };
}

/** White's distance in plies for an index, or null when White doesn't win. */
export function tableDistance(t: EndgameTable, index: number): number | null {
  const v = t.data[index] ?? 0;
  return v === 0 ? null : v - 1;
}
