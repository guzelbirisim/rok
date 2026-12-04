import { describeTimeControl } from '../shared/timeControl';
import type { ModeInfo } from '../types';

export const standardInfo: ModeInfo<'standard'> = {
  id: 'standard',
  label: 'Classic',
  blurb: 'Good old chess, one on one',
  illustration: 'crossedSwords',
  tint: 'play',
  seatsLabel: '1 v 1',
  start: 'challenge',
  defaultConfig: { timeControl: { initialMs: 3 * 60_000, incrementMs: 2_000 }, color: 'random' },
  describeConfig: (config) => describeTimeControl(config.timeControl),
  howTo: {
    intro: 'Two players, 16 pieces each. Trap the other king so it has no way out, and you win.',
    steps: [
      {
        illustration: 'crown',
        title: 'Checkmate wins',
        text: "Attack the other king so it can't escape. That's checkmate, and the game is yours.",
        terms: ['checkmate'],
      },
      {
        illustration: 'chessPawn',
        title: 'Take turns',
        text: 'White moves first, then you take turns. Tap a piece to see its moves as dots, then tap a dot. Land on an enemy piece to capture it.',
      },
      {
        illustration: 'crown',
        title: 'King and queen',
        text: 'King: one square in any direction. Queen: as far as she likes in a straight line or diagonally.',
        terms: ['castling'],
      },
      {
        illustration: 'crossedSwords',
        title: 'Rook and bishop',
        text: 'Rook: as far as it likes, straight up, down or sideways. Bishop: as far as it likes diagonally, so it stays on one color.',
      },
      {
        illustration: 'dash',
        title: 'Knight and pawn',
        text: 'Knight: an L shape (two squares, then one to the side) and it can jump over pieces. Pawn: one square forward (two on its first move), captures one square diagonally, and turns into a queen (or any piece you pick) on the far side.',
        terms: ['promotion', 'en-passant'],
      },
      {
        illustration: 'handshake',
        title: 'Check, draws and time',
        text: 'If your king is attacked (check), you must save it. No legal move but not in check is a draw (stalemate). With a clock, running out of time loses.',
        terms: ['check', 'stalemate', 'draw', 'flag'],
      },
    ],
    tips: [
      'Castle early: the king steps two squares toward a rook and the rook hops over, so your king hides behind pawns.',
      'Fight for the middle of the board with your pawns and knights.',
      "Before you move, check what your opponent's last move attacks.",
      'Pieces are worth about: pawn 1, knight 3, bishop 3, rook 5, queen 9.',
      'Misclicked? Tap Undo to ask your friend for a takeback. They can say yes or no.',
    ],
  },
  activeSeats: (session, game) => (session.status === 'active' ? [game.turn] : []),
  seatColor: (seatId) => (seatId === 'white' || seatId === 'black' ? seatId : undefined),
};
