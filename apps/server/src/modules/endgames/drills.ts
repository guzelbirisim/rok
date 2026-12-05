import { type EndgameTables, kingBox, probeEndgame, scoreEndgameMoves } from '@rok/rules';
import { DRILL_IDS, type DrillId, type EndgameDrillView, HOLD_MOVES } from '@rok/shared';

type DrillMeta = Omit<EndgameDrillView, 'fen' | 'number'> & {
  material: 'KQK' | 'KRK' | 'KPK';
  /** Black to move (the player defends as Black). */
  blackToMove: boolean;
  /** Whether a start position is a good drill: the table's verdict plus the drill's own rules. */
  fits(p: { wk: number; piece: number; bk: number; plies: number | null; fen: string }, tables: EndgameTables): boolean;
};

const rank = (sq: number) => sq >> 3;
const file = (sq: number) => sq & 7;
const onEdge = (sq: number) => rank(sq) === 0 || rank(sq) === 7 || file(sq) === 0 || file(sq) === 7;

/** At least one of the side to move's moves throws the result away, so there is something to get right. */
const hasTrap = (fen: string, tables: EndgameTables, worse: 'draw' | 'loss') =>
  (scoreEndgameMoves(tables, fen) ?? []).some((m) => m.outcome === worse);

export const DRILLS: Record<DrillId, DrillMeta> = {
  'queen-mate': {
    id: 'queen-mate',
    title: /*i18n*/ 'Checkmate with a queen',
    player: 'white',
    goal: 'mate',
    par: 10,
    intro:
      /*i18n*/ 'The red box is where the black king can still go. Make it smaller every move, together with your king, and never leave the king without a move unless it is checkmate.',
    goalText: /*i18n*/ 'Mate in 10 moves or fewer for 3 stars',
    material: 'KQK',
    blackToMove: false,
    // 6 to 8 moves to mate with perfect play and the king in the open. The box hints play perfectly,
    // so following them always earns 3 stars.
    fits: (p, t) =>
      p.plies !== null && p.plies >= 11 && p.plies <= 15 && !onEdge(p.bk) && (kingBox(p.fen)?.size ?? 0) >= 16 && hasTrap(p.fen, t, 'draw'),
  },
  'rook-mate': {
    id: 'rook-mate',
    title: /*i18n*/ 'Checkmate with a rook',
    player: 'white',
    goal: 'mate',
    par: 16,
    intro:
      /*i18n*/ 'The rook builds the walls of the box and your king pushes from the front. Shrink the box one line at a time until the king is on the edge, then mate it there.',
    goalText: /*i18n*/ 'Mate in 16 moves or fewer for 3 stars',
    material: 'KRK',
    blackToMove: false,
    fits: (p, t) =>
      p.plies !== null && p.plies >= 19 && p.plies <= 25 && !onEdge(p.bk) && (kingBox(p.fen)?.size ?? 0) >= 16 && hasTrap(p.fen, t, 'draw'),
  },
  'king-pawn': {
    id: 'king-pawn',
    title: /*i18n*/ 'Win with king and pawn',
    player: 'white',
    goal: 'promote',
    par: 8,
    intro:
      /*i18n*/ 'Walk your king in front of the pawn first, onto a *key square*. Push the pawn only when the black king can no longer stop it. A new queen that is taken right away does not count.',
    goalText: /*i18n*/ 'Promote safely in 8 moves or fewer for 3 stars',
    material: 'KPK',
    blackToMove: false,
    fits: (p, t) =>
      p.plies !== null &&
      p.plies >= 9 &&
      p.plies <= 13 &&
      file(p.piece) > 0 &&
      file(p.piece) < 7 &&
      rank(p.piece) <= 3 &&
      hasTrap(p.fen, t, 'draw'),
  },
  'hold-draw': {
    id: 'hold-draw',
    title: /*i18n*/ 'Hold the draw',
    player: 'black',
    goal: 'hold',
    par: HOLD_MOVES,
    intro:
      /*i18n*/ 'This one is a draw if you defend well. Stay in front of the pawn and use the *opposition*: when the kings face each other, the side that has to move gives way.',
    // Filled in with HOLD_MOVES when the service translates it.
    goalText: /*i18n*/ 'Hold for {moves} moves. No hints for 3 stars',
    material: 'KPK',
    blackToMove: true,
    fits: (p, t) => {
      if (p.plies !== null || file(p.piece) === 0 || file(p.piece) === 7 || rank(p.piece) < 2 || rank(p.piece) > 4) return false;
      const moves = scoreEndgameMoves(t, p.fen) ?? [];
      // Two or more ways to go wrong, and no free pawn to take on move one.
      return moves.filter((m) => m.outcome === 'loss').length >= 2 && !moves.some((m) => m.capture);
    },
  },
};

const PIECE_LETTER = { KQK: 'Q', KRK: 'R', KPK: 'P' } as const;

function fenOf(m: DrillMeta, wk: number, piece: number, bk: number): string {
  const board: string[] = Array<string>(64).fill('');
  board[wk] = 'K';
  board[piece] = PIECE_LETTER[m.material];
  board[bk] = 'k';
  const rows: string[] = [];
  for (let r = 7; r >= 0; r--) {
    let row = '';
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const ch = board[r * 8 + f];
      if (!ch) empty++;
      else {
        row += `${empty || ''}${ch}`;
        empty = 0;
      }
    }
    rows.push(row + (empty || ''));
  }
  return `${rows.join('/')} ${m.blackToMove ? 'b' : 'w'} - - 0 1`;
}

/** A fresh start position for a drill, drawn at random from the positions that fit it. */
export function drillStart(id: DrillId, tables: EndgameTables, random: () => number): EndgameDrillView {
  const m = DRILLS[id];
  const { fits, material: _material, blackToMove: _btm, ...view } = m;
  for (let tries = 0; tries < 200_000; tries++) {
    const wk = Math.floor(random() * 64);
    const piece = Math.floor(random() * 64);
    const bk = Math.floor(random() * 64);
    const fen = fenOf(m, wk, piece, bk);
    const probe = probeEndgame(tables, fen);
    if (probe && fits({ wk, piece, bk, plies: probe.plies, fen }, tables)) return { ...view, number: DRILL_IDS.indexOf(id) + 1, fen };
  }
  throw new Error(`No start position found for the ${id} drill`);
}
