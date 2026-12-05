import type { Lesson } from '@rok/shared';

/** Unit 4, Forks. Written by us; `knightFork` is the spec's example lesson. */

const doubleAttack: Lesson = {
  id: 'forks/double-attack',
  unit: 'forks',
  title: /*i18n*/ 'Double attack',
  summary: /*i18n*/ 'One move, two threats.',
  minutes: 4,
  steps: [
    {
      kind: 'explain',
      fen: '8/1n4b1/8/8/8/8/k7/3RK3 w - - 0 1',
      text: /*i18n*/ 'A *double attack* threatens two things with one move. Your opponent can only save one of them. A double attack by one piece is called a *fork*.',
      marks: { arrows: [{ from: 'd1', to: 'd7', tint: 'lime' }], bad: ['b7', 'g7'] },
    },
    {
      kind: 'move',
      fen: '8/1n4b1/8/8/8/8/k7/3RK3 w - - 0 1',
      line: ['d1d7'],
      text: /*i18n*/ 'Attack both black pieces at once with your rook.',
      hint: /*i18n*/ 'Both pieces stand on the 7th row.',
      done: /*i18n*/ '[[Rd7]] hits the knight and the bishop. One of them falls next move.',
    },
    {
      kind: 'move',
      fen: '4k3/8/8/8/7n/8/8/3QK3 w - - 0 1',
      line: ['d1a4', 'e8f7', 'a4h4'],
      text: /*i18n*/ 'Check the king and hit the knight at the same time.',
      hint: /*i18n*/ 'Find a queen square on the same diagonal as the king and the same row as the knight.',
      done: /*i18n*/ '[[Qa4+]] then [[Qxh4]]. A check is the strongest half of a double attack.',
    },
    {
      kind: 'choose',
      text: /*i18n*/ 'Why does a double attack work so well?',
      options: [
        {
          text: /*i18n*/ 'The opponent has one move, but two problems',
          correct: true,
          why: /*i18n*/ 'Right. They can fix one, and you take the other.',
        },
        { text: /*i18n*/ 'It always gives checkmate', why: /*i18n*/ 'It usually wins material, not the game right away.' },
        { text: /*i18n*/ 'It is a special rule', why: /*i18n*/ 'No special rule. It is just one move that does two jobs.' },
      ],
    },
  ],
};

const pawnForks: Lesson = {
  id: 'forks/pawn-forks',
  unit: 'forks',
  title: /*i18n*/ 'Pawn forks',
  summary: /*i18n*/ 'The smallest piece makes the cheapest fork.',
  minutes: 4,
  steps: [
    {
      kind: 'explain',
      fen: '4k3/8/8/2n1b3/3P4/2P5/8/4K3 b - - 0 1',
      text: /*i18n*/ 'A pawn attacks two squares diagonally in front of it. Push it between two pieces and it *forks* them. Losing a pawn for a piece is a great deal for you.',
      marks: {
        arrows: [
          { from: 'd4', to: 'c5', tint: 'pink' },
          { from: 'd4', to: 'e5', tint: 'pink' },
        ],
      },
    },
    {
      kind: 'move',
      fen: '4k3/8/8/2n1b3/8/2PP4/8/4K3 w - - 0 1',
      line: ['d3d4', 'e5f6', 'd4c5'],
      text: /*i18n*/ 'Fork the knight and the bishop with a pawn.',
      hint: /*i18n*/ 'Push the pawn that stands right between them, two rows down.',
      done: /*i18n*/ '[[d4]] forks both, and [[dxc5]] wins the knight.',
    },
    {
      kind: 'move',
      fen: '4k3/8/8/8/1r1q4/8/1PP5/4K3 w - - 0 1',
      line: ['c2c3'],
      text: /*i18n*/ 'Another pawn fork, this time on a rook and a queen.',
      hint: /*i18n*/ 'One small step forward. The other pawn will guard it.',
      done: /*i18n*/ '[[c3]] hits the rook and the queen, and [[b2]] protects the pawn.',
    },
    {
      kind: 'choose',
      text: /*i18n*/ 'Why are pawn forks so strong?',
      options: [
        {
          text: /*i18n*/ 'The pawn is cheap, so any piece you win is profit',
          correct: true,
          why: /*i18n*/ 'Right. Even if they take the pawn, you win far more.',
        },
        { text: /*i18n*/ 'Pawns can move backward to escape', why: /*i18n*/ 'Pawns never move backward.' },
        { text: /*i18n*/ 'A pawn fork is always check', why: /*i18n*/ 'It does not need to be check to win material.' },
      ],
    },
  ],
};

const queenForks: Lesson = {
  id: 'forks/queen-forks',
  unit: 'forks',
  title: /*i18n*/ 'Queen forks',
  summary: /*i18n*/ 'The queen hits in eight directions.',
  minutes: 4,
  steps: [
    {
      kind: 'explain',
      fen: 'r3k3/8/8/8/4Q3/8/8/4K3 b - - 0 1',
      text: /*i18n*/ 'The queen looks in eight directions, so she finds *forks* everywhere. Here she checks the king and attacks the rook in the corner.',
      marks: {
        arrows: [
          { from: 'e4', to: 'e8', tint: 'pink' },
          { from: 'e4', to: 'a8', tint: 'pink' },
        ],
      },
    },
    {
      kind: 'move',
      fen: 'r3k3/8/8/8/8/8/8/4K2Q w - - 0 1',
      line: ['h1e4', 'e8d8', 'e4a8'],
      text: /*i18n*/ 'Check the king and attack the rook with one queen move.',
      hint: /*i18n*/ 'Find the square in the middle that sees the king and the corner.',
      done: /*i18n*/ '[[Qe4+]] then [[Qxa8+]]. The king had to move, the rook fell.',
    },
    {
      kind: 'move',
      fen: 'r5k1/6p1/p7/8/4n3/8/8/3QK3 w - - 0 1',
      line: ['d1d5', 'g8h7', 'd5a8'],
      text: /*i18n*/ 'One queen move hits the king, the knight and the rook. Find it.',
      hint: /*i18n*/ 'A central square on the diagonal toward the king.',
      wrong: { d1d8: /*i18n*/ 'The rook on a8 takes your queen.' },
      done: /*i18n*/ '[[Qd5+]] attacks three things. After the king moves, [[Qxa8]].',
    },
    {
      kind: 'choose',
      text: /*i18n*/ 'What must you check before a queen fork?',
      options: [
        {
          text: /*i18n*/ 'That the fork square is not guarded',
          correct: true,
          why: /*i18n*/ 'Right. A queen fork on a guarded square just loses the queen.',
        },
        { text: /*i18n*/ 'That the queen has moved before', why: /*i18n*/ 'It does not matter how often the queen has moved.' },
        { text: /*i18n*/ 'Nothing, queens are safe everywhere', why: /*i18n*/ 'Any guarded square is dangerous for the queen.' },
      ],
    },
  ],
};

export const knightFork: Lesson = {
  id: 'forks/knight-fork',
  unit: 'forks',
  title: /*i18n*/ 'The knight fork',
  minutes: 5,
  summary: /*i18n*/ 'One knight, two targets.',
  steps: [
    {
      kind: 'explain',
      fen: 'r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1',
      text: /*i18n*/ 'A *fork* is one piece attacking two things at once. Knights are great at it: they jump, so nothing can block them. This knight checks the king and hits the rook.',
      marks: {
        arrows: [
          { from: 'c7', to: 'e8', tint: 'pink' },
          { from: 'c7', to: 'a8', tint: 'pink' },
        ],
      },
    },
    {
      kind: 'move',
      fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1',
      line: ['d5c7', 'e8d7', 'c7a8'],
      text: /*i18n*/ 'Your turn. Find the square where the knight checks the king *and* attacks the rook.',
      hint: /*i18n*/ 'Look at the squares next to the rook.',
      wrong: { d5f6: /*i18n*/ 'Check, but nothing else is attacked. The king just steps away.' },
      done: /*i18n*/ 'The king has to move, and [[Nxa8]] wins the rook.',
    },
    {
      kind: 'choose',
      fen: 'r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1',
      text: /*i18n*/ 'Why does the fork work?',
      options: [
        {
          text: /*i18n*/ 'Black must answer the check first',
          correct: true,
          why: /*i18n*/ 'Right. A check has to be answered, so there is no time to save the rook.',
        },
        {
          text: /*i18n*/ 'The knight can capture the king',
          why: /*i18n*/ 'Kings are never captured. Check means the king must get out of attack.',
        },
        { text: /*i18n*/ 'The rook cannot move', why: /*i18n*/ 'It could move, but Black has to deal with the check first.' },
      ],
    },
    {
      kind: 'move',
      fen: '2q3k1/5ppp/8/3N4/8/8/5PPP/6K1 w - - 0 1',
      line: ['d5e7', 'g8h8', 'e7c8'],
      text: /*i18n*/ 'Fork the king and the queen. Pick a square nobody guards.',
      hint: /*i18n*/ 'The queen is on c8. Which knight square hits c8 and g8?',
      wrong: { d5f6: /*i18n*/ 'The g7 pawn takes your knight.' },
      done: /*i18n*/ 'A *royal fork*: [[Ne7+]] then [[Nxc8]] wins the queen.',
    },
  ],
};

const royalFork: Lesson = {
  id: 'forks/royal-fork',
  unit: 'forks',
  title: /*i18n*/ 'The royal fork',
  summary: /*i18n*/ 'Fork the king and the queen.',
  minutes: 4,
  steps: [
    {
      kind: 'explain',
      fen: '4k3/2N5/q7/8/8/8/8/4K3 b - - 0 1',
      text: /*i18n*/ 'A *royal fork* attacks the king and the queen together. The king must move, and the queen is lost. It is the best fork there is.',
      marks: {
        arrows: [
          { from: 'c7', to: 'e8', tint: 'pink' },
          { from: 'c7', to: 'a6', tint: 'pink' },
        ],
      },
    },
    {
      kind: 'move',
      fen: '4k3/8/q7/1N6/8/8/8/4K3 w - - 0 1',
      line: ['b5c7', 'e8d7', 'c7a6'],
      text: /*i18n*/ 'Find the knight jump that hits the king and the queen.',
      hint: /*i18n*/ 'The square is right between them, one row below the king.',
      done: /*i18n*/ '[[Nc7+]] and [[Nxa6]]. The queen is gone.',
    },
    {
      kind: 'move',
      fen: '8/8/2q1k3/8/3PP3/8/8/4K3 w - - 0 1',
      line: ['d4d5', 'e6d6', 'd5c6'],
      text: /*i18n*/ 'A pawn can make a royal fork too. Your other pawn guards it.',
      hint: /*i18n*/ 'Push the pawn that lands between the king and the queen.',
      done: /*i18n*/ '[[d5+]] and [[dxc6]]. A pawn beat a queen.',
    },
    {
      kind: 'choose',
      text: /*i18n*/ 'After a royal fork, what does your opponent have to do first?',
      options: [
        { text: /*i18n*/ 'Get the king out of check', correct: true, why: /*i18n*/ 'Right. So the queen is left behind for you.' },
        { text: /*i18n*/ 'Save the queen', why: /*i18n*/ 'The check comes first, by the rules.' },
        {
          text: /*i18n*/ 'Take the forking piece with the queen',
          why: /*i18n*/ 'Only if it is possible. Usually the fork square is safe from the queen.',
        },
      ],
    },
  ],
};

export const forksLessons: Lesson[] = [doubleAttack, pawnForks, queenForks, knightFork, royalFork];
