/** Beginner-level definitions shown by `<Term>` and in How to play sheets. One short sentence each. */
export const GLOSSARY = {
  check: { title: 'Check', text: 'The king is under attack. The player in check must get out of it right away.' },
  checkmate: { title: 'Checkmate', text: 'The king is in check and has no way out. That ends the game and the attacker wins.' },
  stalemate: { title: 'Stalemate', text: "The player to move isn't in check but has no legal move. The game is a draw." },
  draw: { title: 'Draw', text: 'Nobody wins: both players agree to stop, or the position makes winning impossible.' },
  resign: { title: 'Resign', text: 'Giving up the game. Your opponent wins.' },
  abort: { title: 'Abort', text: 'Cancel a game before both players have moved. Nobody wins or loses.' },
  flag: {
    title: 'Out of time',
    text: 'Your clock reached zero. You lose, unless your opponent has too few pieces left to ever checkmate.',
  },
  increment: {
    title: 'Increment',
    text: 'Bonus seconds added to your clock after every move you make. "3+2" means 3 minutes plus 2 seconds per move.',
  },
  'time-control': {
    title: 'Time control',
    text: 'How much time each player gets for the whole game, like "5+3": 5 minutes each, plus 3 seconds per move.',
  },
  castling: {
    title: 'Castling',
    text: 'A special move: the king steps two squares toward a rook and the rook jumps over it. Only if neither has moved yet.',
  },
  'en-passant': {
    title: 'En passant',
    text: 'A pawn that just moved two squares can be captured by an enemy pawn beside it, as if it had moved only one.',
  },
  promotion: {
    title: 'Promotion',
    text: 'A pawn that reaches the last row turns into a queen, rook, bishop or knight. Most people pick a queen.',
  },
  material: { title: 'Material', text: 'The pieces you have left. Rough values: pawn 1, knight 3, bishop 3, rook 5, queen 9.' },
  eval: {
    title: 'Evaluation',
    text: 'The computer\'s guess of who is better, in pawns. "+2.5" means White is ahead by about two and a half pawns.',
  },
  accuracy: { title: 'Accuracy', text: "How close your moves were to the computer's best moves, from 0 to 100." },
  rematch: { title: 'Rematch', text: 'Play again with the same people and settings. Colors swap.' },
  takeback: {
    title: 'Takeback',
    text: 'Asking your opponent to undo your last move. If they say yes, you play that turn again.',
  },
  'open-challenge': {
    title: 'Open challenge',
    text: 'A game offer anyone in the room can accept, instead of one sent to a single friend.',
  },
  table: { title: 'Table', text: 'A game waiting for players. Sit in a free seat, then the host starts it when enough people are ready.' },
  spectate: { title: 'Watch', text: 'Follow a game live without playing in it.' },
  quest: {
    title: 'Daily quest',
    text: 'One new winning position each day, the same for everyone. Win it in as few moves as you can.',
  },
  pocket: { title: 'Pocket', text: 'Pieces your teammate captured, waiting for you to drop them onto your board.' },
  drop: { title: 'Drop', text: 'Instead of moving, place a piece from your pocket on any empty square.' },
} as const satisfies Record<string, { title: string; text: string }>;

export type TermId = keyof typeof GLOSSARY;
