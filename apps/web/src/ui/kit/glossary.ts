import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';

/** Beginner-level definitions shown by `<Term>` and in How to play sheets. One short sentence each. */
export const GLOSSARY = {
  check: { title: msg`Check`, text: msg`The king is under attack. The player in check must get out of it right away.` },
  checkmate: { title: msg`Checkmate`, text: msg`The king is in check and has no way out. That ends the game and the attacker wins.` },
  stalemate: { title: msg`Stalemate`, text: msg`The player to move isn't in check but has no legal move. The game is a draw.` },
  draw: { title: msg`Draw`, text: msg`Nobody wins: both players agree to stop, or the position makes winning impossible.` },
  resign: { title: msg`Resign`, text: msg`Giving up the game. Your opponent wins.` },
  abort: { title: msg`Abort`, text: msg`Cancel a game before both players have moved. Nobody wins or loses.` },
  flag: {
    title: msg`Out of time`,
    text: msg`Your clock reached zero. You lose, unless your opponent has too few pieces left to ever checkmate.`,
  },
  increment: {
    title: msg`Increment`,
    text: msg`Bonus seconds added to your clock after every move you make. "3+2" means 3 minutes plus 2 seconds per move.`,
  },
  'time-control': {
    title: msg`Time control`,
    text: msg`How much time each player gets for the whole game, like "5+3": 5 minutes each, plus 3 seconds per move.`,
  },
  castling: {
    title: msg`Castling`,
    text: msg`A special move: the king steps two squares toward a rook and the rook jumps over it. Only if neither has moved yet.`,
  },
  'en-passant': {
    title: msg`En passant`,
    text: msg`A pawn that just moved two squares can be captured by an enemy pawn beside it, as if it had moved only one.`,
  },
  promotion: {
    title: msg`Promotion`,
    text: msg`A pawn that reaches the last row turns into a queen, rook, bishop or knight. Most people pick a queen.`,
  },
  material: { title: msg`Material`, text: msg`The pieces you have left. Rough values: pawn 1, knight 3, bishop 3, rook 5, queen 9.` },
  eval: {
    title: msg`Evaluation`,
    text: msg`The computer's guess of who is better, in pawns. "+2.5" means White is ahead by about two and a half pawns.`,
  },
  accuracy: { title: msg`Accuracy`, text: msg`How close your moves were to the computer's best moves, from 0 to 100.` },
  rematch: { title: msg`Rematch`, text: msg`Play again with the same people and settings. Colors swap.` },
  takeback: {
    title: msg`Takeback`,
    text: msg`Asking your opponent to undo your last move. If they say yes, you play that turn again.`,
  },
  'open-challenge': {
    title: msg`Open challenge`,
    text: msg`A game offer anyone in the room can accept, instead of one sent to a single friend.`,
  },
  table: {
    title: msg`Table`,
    text: msg`A game waiting for players. Sit in a free seat, then the host starts it when enough people are ready.`,
  },
  spectate: { title: msg`Watch`, text: msg`Follow a game live without playing in it.` },
  simul: {
    title: msg`Simul`,
    text: msg`Short for simultaneous: one player plays several opponents at once, each on their own board.`,
  },
  quest: {
    title: msg`Daily quest`,
    text: msg`One new winning position each day, the same for everyone. Checkmate the bot, with moves as good as you can find.`,
  },
  pocket: { title: msg`Pocket`, text: msg`Pieces your teammate captured, waiting for you to drop them onto your board.` },
  drop: { title: msg`Drop`, text: msg`Instead of moving, place a piece from your pocket on any empty square.` },
  fork: { title: msg`Fork`, text: msg`One piece attacks two enemy pieces at once. Your opponent can save only one of them.` },
  pin: {
    title: msg`Pin`,
    text: msg`A piece can't move without exposing a more valuable piece behind it, like its king or queen.`,
  },
  skewer: { title: msg`Skewer`, text: msg`A pin in reverse: the valuable piece is in front, and when it moves you take the one behind.` },
  outpost: { title: msg`Outpost`, text: msg`A safe square in the enemy half that no enemy pawn can ever attack. Great for a knight.` },
  opposition: {
    title: msg`Opposition`,
    text: msg`Kings face each other with one square between. The side not to move wins the standoff and makes the other king give way.`,
  },
  'key-square': {
    title: msg`Key square`,
    text: msg`A square that wins the game: if your king gets there, your pawn will promote whatever the other side does.`,
  },
  'isolated-pawn': {
    title: msg`Isolated pawn`,
    text: msg`A pawn with no friendly pawns on the files next to it, so only pieces can defend it.`,
  },
  repertoire: { title: msg`Repertoire`, text: msg`The openings you choose to play, and the moves you know in them.` },
  'training-level': {
    title: msg`Training level`,
    text: msg`Every filled bar in Advanced training counts. Two bars make one level.`,
  },
  'back-rank': { title: msg`Back rank`, text: msg`A king's home row. Boxed in by its own pawns, a rook or queen there can checkmate it.` },
  'hanging-piece': {
    title: msg`Hanging piece`,
    text: msg`A piece that can be taken for free, because nothing protects it or a cheaper piece attacks it.`,
  },
  'top-lines': {
    title: msg`Top lines`,
    text: msg`The computer's best moves from here, each with the moves it expects next and who comes out ahead.`,
  },
  amazon: { title: msg`Amazon`, text: msg`A guest piece from Chaos that moves like a queen or like a knight.` },
  cannon: {
    title: msg`Cannon`,
    text: msg`A guest piece from Chinese chess: moves like a rook, but captures by jumping over exactly one piece.`,
  },
  mole: { title: msg`Mole`, text: msg`A guest piece that moves like a rook and digs under the board from the left edge to the right one.` },
  'draughts-man': {
    title: msg`Draughts man`,
    text: msg`A guest piece from draughts: steps diagonally forward and captures by jumping over a neighbor, maybe several times.`,
  },
  'draughts-king': {
    title: msg`Draughts king`,
    text: msg`A Draughts man that reached the last row: it steps and jumps diagonally in any direction.`,
  },
  'grey-stone': {
    title: msg`Grey stone`,
    text: msg`A piece of a player who is out. It blocks the way and can be taken, but never moves.`,
  },
} as const satisfies Record<string, { title: MessageDescriptor; text: MessageDescriptor }>;

export type TermId = keyof typeof GLOSSARY;
