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
  simul: {
    title: 'Simul',
    text: 'Short for simultaneous: one player plays several opponents at once, each on their own board.',
  },
  quest: {
    title: 'Daily quest',
    text: 'One new winning position each day, the same for everyone. Win it in as few moves as you can.',
  },
  pocket: { title: 'Pocket', text: 'Pieces your teammate captured, waiting for you to drop them onto your board.' },
  drop: { title: 'Drop', text: 'Instead of moving, place a piece from your pocket on any empty square.' },
  fork: { title: 'Fork', text: 'One piece attacks two enemy pieces at once. Your opponent can save only one of them.' },
  pin: {
    title: 'Pin',
    text: "A piece can't move without exposing a more valuable piece behind it, like its king or queen.",
  },
  skewer: { title: 'Skewer', text: 'A pin in reverse: the valuable piece is in front, and when it moves you take the one behind.' },
  outpost: { title: 'Outpost', text: 'A safe square in the enemy half that no enemy pawn can ever attack. Great for a knight.' },
  opposition: {
    title: 'Opposition',
    text: 'Kings face each other with one square between. The side not to move wins the standoff and makes the other king give way.',
  },
  'key-square': {
    title: 'Key square',
    text: 'A square that wins the game: if your king gets there, your pawn will promote whatever the other side does.',
  },
  'isolated-pawn': { title: 'Isolated pawn', text: 'A pawn with no friendly pawns on the files next to it, so only pieces can defend it.' },
  repertoire: { title: 'Repertoire', text: 'The openings you choose to play, and the moves you know in them.' },
  'training-level': {
    title: 'Training level',
    text: 'Every filled bar in Advanced training counts. Two bars make one level.',
  },
  'back-rank': { title: 'Back rank', text: "A king's home row. Boxed in by its own pawns, a rook or queen there can checkmate it." },
  'hanging-piece': {
    title: 'Hanging piece',
    text: 'A piece that can be taken for free, because nothing protects it or a cheaper piece attacks it.',
  },
  'top-lines': {
    title: 'Top lines',
    text: "The computer's best moves from here, each with the moves it expects next and who comes out ahead.",
  },
  amazon: { title: 'Amazon', text: 'A guest piece from Chaos that moves like a queen or like a knight.' },
  cannon: { title: 'Cannon', text: 'A guest piece from Chinese chess: moves like a rook, but captures by jumping over exactly one piece.' },
  'pac-man': { title: 'Pac-Man', text: 'A guest piece that moves like a rook and wraps around from the left edge to the right one.' },
  'draughts-man': {
    title: 'Draughts man',
    text: 'A guest piece from draughts: steps diagonally forward and captures by jumping over a neighbor, maybe several times.',
  },
  'draughts-king': {
    title: 'Draughts king',
    text: 'A Draughts man that reached the last row: it steps and jumps diagonally in any direction.',
  },
  'grey-stone': { title: 'Grey stone', text: 'A piece of a player who is out. It blocks the way and can be taken, but never moves.' },
} as const satisfies Record<string, { title: string; text: string }>;

export type TermId = keyof typeof GLOSSARY;
