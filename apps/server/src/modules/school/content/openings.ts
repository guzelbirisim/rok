import type { Lesson } from '@rok/shared';

/** Unit 6, Opening basics. Written by us; the moves are standard opening theory (facts). */

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2';
const AFTER_NC6 = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
const ITALIAN = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';

const center: Lesson = {
  id: 'openings/center',
  unit: 'openings',
  title: 'Control the center',
  summary: 'Pawns and pieces aim at the middle.',
  minutes: 4,
  steps: [
    {
      kind: 'explain',
      fen: START,
      text: 'The four middle squares are the *center*. Pieces there reach more of the board. Start the game by putting a pawn in the center.',
      marks: { good: ['d4', 'e4', 'd5', 'e5'] },
    },
    {
      kind: 'move',
      fen: START,
      line: ['e2e4'],
      text: 'Push the king pawn two squares into the center.',
      hint: 'The pawn in front of your king, on e2.',
      done: '[[e4]]. It grabs the center and opens lines for your queen and bishop.',
    },
    {
      kind: 'move',
      fen: AFTER_NC6,
      line: ['d2d4'],
      text: 'Both sides have a pawn and a knight out. Add a second pawn to the center.',
      hint: 'The pawn next to your e-pawn.',
      done: '[[d4]]. Two pawns side by side in the middle.',
    },
    {
      kind: 'choose',
      fen: START,
      text: 'Which first move fights for the center?',
      options: [
        { text: '[[d4]]', correct: true, why: 'Right. Like e4, it takes a central square.' },
        { text: '[[a4]]', why: 'The a-pawn is on the edge. It does nothing for the center.' },
        { text: '[[h4]]', why: 'The h-pawn is on the edge and weakens your king side.' },
      ],
    },
  ],
};

const develop: Lesson = {
  id: 'openings/develop',
  unit: 'openings',
  title: 'Develop your pieces',
  summary: 'Knights and bishops out first.',
  minutes: 4,
  steps: [
    {
      kind: 'explain',
      fen: ITALIAN,
      text: 'Getting pieces off the back row is called *developing*. Bring out knights and bishops early, toward the center, and move each one once.',
      marks: { good: ['f3', 'c4', 'c6', 'c5'] },
    },
    {
      kind: 'move',
      fen: AFTER_E4_E5,
      line: ['g1f3'],
      text: 'Develop a knight toward the center, attacking the e5 pawn.',
      hint: 'The knight on g1.',
      wrong: { g1h3: 'A knight on the edge sees few squares. Head for the center.' },
      done: '[[Nf3]]. Developed, and it hits e5.',
    },
    {
      kind: 'move',
      fen: AFTER_NC6,
      line: ['f1c4'],
      text: "Develop your bishop to a square where it aims at Black's weak f7 pawn.",
      hint: 'The bishop on f1 can go three squares up the diagonal.',
      done: '[[Bc4]]. It points straight at f7.',
    },
    {
      kind: 'choose',
      text: 'Which pieces should usually come out first?',
      options: [
        { text: 'Knights and bishops', correct: true, why: 'Right. Rooks and the queen come later, when lines open.' },
        { text: 'Rooks', why: 'Rooks need open lines first. They come out later.' },
        { text: 'The king', why: 'The king wants safety, not action, in the opening.' },
      ],
    },
  ],
};

const castle: Lesson = {
  id: 'openings/castle',
  unit: 'openings',
  title: 'Castle early',
  summary: 'Tuck the king away and connect the rooks.',
  minutes: 4,
  steps: [
    {
      kind: 'explain',
      fen: ITALIAN,
      text: 'The king is in danger in the middle, where lines open up. *Castling* puts it behind a wall of pawns and brings a rook toward the center.',
      marks: { arrows: [{ from: 'e1', to: 'g1', tint: 'lime' }] },
    },
    {
      kind: 'move',
      fen: ITALIAN,
      line: ['e1g1'],
      text: 'Your knight and bishop are out. Castle now.',
      hint: 'Move the king two squares toward the rook on h1.',
      done: '[[O-O]]. King safe, rook ready.',
    },
    {
      kind: 'explain',
      fen: 'r1bq1rk1/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 2 6',
      text: 'Both kings are castled. Soon the queen will move too, and the two rooks will see each other. That is called *connecting the rooks*.',
      marks: { good: ['g1', 'g8'] },
    },
    {
      kind: 'choose',
      text: 'When should you castle?',
      options: [
        { text: 'Early, once the pieces between king and rook are out', correct: true, why: 'Right. Usually within the first ten moves.' },
        { text: 'Never, the king should fight', why: 'In the opening the king is a target. Keep it safe.' },
        { text: 'Only when you are in check', why: 'You may not castle while in check.' },
      ],
    },
  ],
};

const queenEarly: Lesson = {
  id: 'openings/queen-early',
  unit: 'openings',
  title: "Don't rush the queen",
  summary: 'Why bringing the queen out early backfires.',
  minutes: 4,
  steps: [
    {
      kind: 'explain',
      fen: 'rnbqkbnr/pppp1ppp/8/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR b KQkq - 1 2',
      text: 'White brought the queen out on move two. It threatens the e5 pawn and the f7 pawn. You play Black here: defend calmly, and develop pieces that kick the queen around.',
      marks: {
        arrows: [
          { from: 'h5', to: 'e5', tint: 'pink' },
          { from: 'h5', to: 'f7', tint: 'pink' },
        ],
      },
    },
    {
      kind: 'move',
      fen: 'rnbqkbnr/pppp1ppp/8/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR b KQkq - 1 2',
      line: ['b8c6'],
      text: 'Defend the e5 pawn by developing a knight.',
      hint: 'The knight on b8 can guard e5.',
      done: '[[Nc6]]. Pawn safe, knight out.',
    },
    {
      kind: 'move',
      fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
      line: ['g7g6', 'h5f3', 'g8f6'],
      text: 'Now queen and bishop both aim at f7: [[Qxf7]] would be mate. Block the queen with a pawn so it has to run.',
      hint: 'A pawn one step in front of your king side knight.',
      wrong: { g8f6: 'Natural, but [[Qxf7#]] is checkmate. Block the queen first.' },
      done: '[[g6]] kicks the queen, then [[Nf6]] develops. Black is doing great.',
    },
    {
      kind: 'choose',
      text: 'Why is bringing the queen out early risky?',
      options: [
        {
          text: 'Smaller pieces chase it and gain time',
          correct: true,
          why: 'Right. Each kick develops their piece while your queen wastes a move.',
        },
        { text: 'It is against the rules', why: 'It is allowed, just usually not good.' },
        { text: 'The queen is weak in the opening', why: 'The queen is strong. That is why losing time running away hurts.' },
      ],
    },
  ],
};

const italian: Lesson = {
  id: 'openings/italian',
  unit: 'openings',
  title: 'Your first opening',
  summary: 'The Italian Game, move by move.',
  minutes: 5,
  steps: [
    {
      kind: 'explain',
      fen: ITALIAN,
      text: 'The *Italian Game* uses everything you learned: a center pawn, quick knights and bishops, and an early castle. Let us play it.',
      marks: { arrows: [{ from: 'c4', to: 'f7', tint: 'cyan' }] },
    },
    {
      kind: 'move',
      fen: START,
      line: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'],
      text: 'Play the first three moves: [[e4]], then [[Nf3]], then [[Bc4]].',
      hint: 'Center pawn, king side knight, then the bishop to c4.',
      done: '[[e4]] [[Nf3]] [[Bc4]]. That is the Italian Game.',
    },
    {
      kind: 'choose',
      fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3',
      text: 'What is the bishop on c4 aiming at?',
      options: [
        {
          text: 'The f7 pawn, the weakest square near the black king',
          correct: true,
          why: 'Right. Only the king protects f7 at the start.',
        },
        { text: 'The black queen', why: "The queen is on d8, not on the bishop's diagonal." },
        { text: 'Nothing, it just looks nice', why: 'It aims at f7, next to the black king.' },
      ],
    },
    {
      kind: 'move',
      fen: ITALIAN,
      line: ['c2c3', 'g8f6', 'd2d4'],
      text: 'Black copied you with [[Bc5]]. Prepare a big center: first [[c3]], then [[d4]].',
      hint: 'The c-pawn goes one step so the d-pawn can follow.',
      done: '[[c3]] and [[d4]]. A strong center for White.',
    },
    {
      kind: 'explain',
      fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2BPP3/2P2N2/PP3PPP/RNBQK2R b KQkq d3 0 5',
      text: 'Well played! Want to go further? The Openings practice teaches the Italian Game move by move, with a quiz at the end.',
    },
  ],
};

export const openingsLessons: Lesson[] = [center, develop, castle, queenEarly, italian];
