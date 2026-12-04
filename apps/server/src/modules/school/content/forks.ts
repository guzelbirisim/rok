import type { Lesson } from '@rok/shared';

/** Unit 4, Forks. Written by us; `knightFork` is the spec's example lesson. */

const doubleAttack: Lesson = {
  id: 'forks/double-attack',
  unit: 'forks',
  title: 'Double attack',
  summary: 'One move, two threats.',
  minutes: 4,
  steps: [
    {
      kind: 'explain',
      fen: '8/1n4b1/8/8/8/8/k7/3RK3 w - - 0 1',
      text: 'A *double attack* threatens two things with one move. Your opponent can only save one of them. A double attack by one piece is called a *fork*.',
      marks: { arrows: [{ from: 'd1', to: 'd7', tint: 'lime' }], bad: ['b7', 'g7'] },
    },
    {
      kind: 'move',
      fen: '8/1n4b1/8/8/8/8/k7/3RK3 w - - 0 1',
      line: ['d1d7'],
      text: 'Attack both black pieces at once with your rook.',
      hint: 'Both pieces stand on the 7th row.',
      done: '[[Rd7]] hits the knight and the bishop. One of them falls next move.',
    },
    {
      kind: 'move',
      fen: '4k3/8/8/8/7n/8/8/3QK3 w - - 0 1',
      line: ['d1a4', 'e8f7', 'a4h4'],
      text: 'Check the king and hit the knight at the same time.',
      hint: 'Find a queen square on the same diagonal as the king and the same row as the knight.',
      done: '[[Qa4+]] then [[Qxh4]]. A check is the strongest half of a double attack.',
    },
    {
      kind: 'choose',
      text: 'Why does a double attack work so well?',
      options: [
        { text: 'The opponent has one move, but two problems', correct: true, why: 'Right. They can fix one, and you take the other.' },
        { text: 'It always gives checkmate', why: 'It usually wins material, not the game right away.' },
        { text: 'It is a special rule', why: 'No special rule. It is just one move that does two jobs.' },
      ],
    },
  ],
};

const pawnForks: Lesson = {
  id: 'forks/pawn-forks',
  unit: 'forks',
  title: 'Pawn forks',
  summary: 'The smallest piece makes the cheapest fork.',
  minutes: 4,
  steps: [
    {
      kind: 'explain',
      fen: '4k3/8/8/2n1b3/3P4/2P5/8/4K3 b - - 0 1',
      text: 'A pawn attacks two squares diagonally in front of it. Push it between two pieces and it *forks* them. Losing a pawn for a piece is a great deal for you.',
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
      text: 'Fork the knight and the bishop with a pawn.',
      hint: 'Push the pawn that stands right between them, two rows down.',
      done: '[[d4]] forks both, and [[dxc5]] wins the knight.',
    },
    {
      kind: 'move',
      fen: '4k3/8/8/8/1r1q4/8/1PP5/4K3 w - - 0 1',
      line: ['c2c3'],
      text: 'Another pawn fork, this time on a rook and a queen.',
      hint: 'One small step forward. The other pawn will guard it.',
      done: '[[c3]] hits the rook and the queen, and [[b2]] protects the pawn.',
    },
    {
      kind: 'choose',
      text: 'Why are pawn forks so strong?',
      options: [
        {
          text: 'The pawn is cheap, so any piece you win is profit',
          correct: true,
          why: 'Right. Even if they take the pawn, you win far more.',
        },
        { text: 'Pawns can move backward to escape', why: 'Pawns never move backward.' },
        { text: 'A pawn fork is always check', why: 'It does not need to be check to win material.' },
      ],
    },
  ],
};

const queenForks: Lesson = {
  id: 'forks/queen-forks',
  unit: 'forks',
  title: 'Queen forks',
  summary: 'The queen hits in eight directions.',
  minutes: 4,
  steps: [
    {
      kind: 'explain',
      fen: 'r3k3/8/8/8/4Q3/8/8/4K3 b - - 0 1',
      text: 'The queen looks in eight directions, so she finds *forks* everywhere. Here she checks the king and attacks the rook in the corner.',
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
      text: 'Check the king and attack the rook with one queen move.',
      hint: 'Find the square in the middle that sees the king and the corner.',
      done: '[[Qe4+]] then [[Qxa8+]]. The king had to move, the rook fell.',
    },
    {
      kind: 'move',
      fen: 'r5k1/6p1/p7/8/4n3/8/8/3QK3 w - - 0 1',
      line: ['d1d5', 'g8h7', 'd5a8'],
      text: 'One queen move hits the king, the knight and the rook. Find it.',
      hint: 'A central square on the diagonal toward the king.',
      wrong: { d1d8: 'The rook on a8 takes your queen.' },
      done: '[[Qd5+]] attacks three things. After the king moves, [[Qxa8]].',
    },
    {
      kind: 'choose',
      text: 'What must you check before a queen fork?',
      options: [
        {
          text: 'That the fork square is not guarded',
          correct: true,
          why: 'Right. A queen fork on a guarded square just loses the queen.',
        },
        { text: 'That the queen has moved before', why: 'It does not matter how often the queen has moved.' },
        { text: 'Nothing, queens are safe everywhere', why: 'Any guarded square is dangerous for the queen.' },
      ],
    },
  ],
};

export const knightFork: Lesson = {
  id: 'forks/knight-fork',
  unit: 'forks',
  title: 'The knight fork',
  minutes: 5,
  summary: 'One knight, two targets.',
  steps: [
    {
      kind: 'explain',
      fen: 'r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1',
      text: 'A *fork* is one piece attacking two things at once. Knights are great at it: they jump, so nothing can block them. This knight checks the king and hits the rook.',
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
      text: 'Your turn. Find the square where the knight checks the king *and* attacks the rook.',
      hint: 'Look at the squares next to the rook.',
      wrong: { d5f6: 'Check, but nothing else is attacked. The king just steps away.' },
      done: 'The king has to move, and [[Nxa8]] wins the rook.',
    },
    {
      kind: 'choose',
      fen: 'r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1',
      text: 'Why does the fork work?',
      options: [
        {
          text: 'Black must answer the check first',
          correct: true,
          why: 'Right. A check has to be answered, so there is no time to save the rook.',
        },
        { text: 'The knight can capture the king', why: 'Kings are never captured. Check means the king must get out of attack.' },
        { text: 'The rook cannot move', why: 'It could move, but Black has to deal with the check first.' },
      ],
    },
    {
      kind: 'move',
      fen: '2q3k1/5ppp/8/3N4/8/8/5PPP/6K1 w - - 0 1',
      line: ['d5e7', 'g8h8', 'e7c8'],
      text: 'Fork the king and the queen. Pick a square nobody guards.',
      hint: 'The queen is on c8. Which knight square hits c8 and g8?',
      wrong: { d5f6: 'The g7 pawn takes your knight.' },
      done: 'A *royal fork*: [[Ne7+]] then [[Nxc8]] wins the queen.',
    },
  ],
};

const royalFork: Lesson = {
  id: 'forks/royal-fork',
  unit: 'forks',
  title: 'The royal fork',
  summary: 'Fork the king and the queen.',
  minutes: 4,
  steps: [
    {
      kind: 'explain',
      fen: '4k3/2N5/q7/8/8/8/8/4K3 b - - 0 1',
      text: 'A *royal fork* attacks the king and the queen together. The king must move, and the queen is lost. It is the best fork there is.',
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
      text: 'Find the knight jump that hits the king and the queen.',
      hint: 'The square is right between them, one row below the king.',
      done: '[[Nc7+]] and [[Nxa6]]. The queen is gone.',
    },
    {
      kind: 'move',
      fen: '8/8/2q1k3/8/3PP3/8/8/4K3 w - - 0 1',
      line: ['d4d5', 'e6d6', 'd5c6'],
      text: 'A pawn can make a royal fork too. Your other pawn guards it.',
      hint: 'Push the pawn that lands between the king and the queen.',
      done: '[[d5+]] and [[dxc6]]. A pawn beat a queen.',
    },
    {
      kind: 'choose',
      text: 'After a royal fork, what does your opponent have to do first?',
      options: [
        { text: 'Get the king out of check', correct: true, why: 'Right. So the queen is left behind for you.' },
        { text: 'Save the queen', why: 'The check comes first, by the rules.' },
        { text: 'Take the forking piece with the queen', why: 'Only if it is possible. Usually the fork square is safe from the queen.' },
      ],
    },
  ],
};

export const forksLessons: Lesson[] = [doubleAttack, pawnForks, queenForks, knightFork, royalFork];
