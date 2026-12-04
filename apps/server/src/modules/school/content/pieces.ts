import type { Lesson } from '@rok/shared';

/** Unit 1, How pieces move: one lesson per piece, collect steps and a first capture. Written by us. */

const rook: Lesson = {
  id: 'pieces/rook',
  unit: 'pieces',
  title: 'The rook',
  summary: 'The rook moves in straight lines.',
  minutes: 3,
  steps: [
    {
      kind: 'explain',
      fen: '4k3/8/8/8/3R4/8/8/4K3 w - - 0 1',
      text: 'The *rook* moves in straight lines: up, down, left or right, as far as it likes. It cannot jump over pieces.',
      marks: {
        arrows: [
          { from: 'd4', to: 'd8', tint: 'lime' },
          { from: 'd4', to: 'd1', tint: 'lime' },
          { from: 'd4', to: 'a4', tint: 'lime' },
          { from: 'd4', to: 'h4', tint: 'lime' },
        ],
      },
    },
    {
      kind: 'collect',
      text: 'Tap a square to move the rook. *Collect all 3 stars* in as few moves as you can.',
      piece: 'R',
      from: 'a1',
      targets: ['a5', 'e5', 'e8'],
      par: 3,
    },
    {
      kind: 'collect',
      text: 'The pawn on b5 is in the way. Rooks cannot jump, so find a way around it.',
      piece: 'R',
      from: 'b2',
      targets: ['b7', 'g7'],
      blocked: ['b5'],
      par: 3,
    },
    {
      kind: 'move',
      fen: '4k3/8/1b6/8/8/8/8/1R2K3 w - - 0 1',
      line: ['b1b6'],
      text: 'Your first *capture*: move onto an enemy piece to take it off the board. Take the bishop.',
      hint: 'The bishop is on the same file as your rook.',
      done: '[[Rxb6]]. The bishop is gone, and your rook stands where it was.',
    },
  ],
};

const bishop: Lesson = {
  id: 'pieces/bishop',
  unit: 'pieces',
  title: 'The bishop',
  summary: 'The bishop slides on diagonals.',
  minutes: 3,
  steps: [
    {
      kind: 'explain',
      fen: '4k3/8/8/8/3B4/8/8/4K3 w - - 0 1',
      text: 'The *bishop* slides along diagonals, as far as it likes. It always stays on squares of one color.',
      marks: {
        arrows: [
          { from: 'd4', to: 'h8', tint: 'lime' },
          { from: 'd4', to: 'a7', tint: 'lime' },
          { from: 'd4', to: 'a1', tint: 'lime' },
          { from: 'd4', to: 'g1', tint: 'lime' },
        ],
      },
    },
    {
      kind: 'collect',
      text: 'Slide the bishop to *collect both stars*.',
      piece: 'B',
      from: 'c1',
      targets: ['e3', 'h6'],
      par: 2,
    },
    {
      kind: 'collect',
      text: 'Three stars this time. Plan your path before you move.',
      piece: 'B',
      from: 'f1',
      targets: ['b5', 'd7', 'g4'],
      par: 3,
    },
    {
      kind: 'move',
      fen: '4k3/8/8/1r6/8/8/8/4KB2 w - - 0 1',
      line: ['f1b5'],
      text: 'Take the rook with your bishop.',
      hint: 'Follow the diagonal from your bishop up and to the left.',
      done: '[[Bxb5]]. A bishop for free is a great trade, and it even gives check.',
    },
  ],
};

const knight: Lesson = {
  id: 'pieces/knight',
  unit: 'pieces',
  title: 'The knight',
  summary: 'The knight jumps in an L.',
  minutes: 3,
  steps: [
    {
      kind: 'explain',
      fen: '4k3/8/8/8/3N4/8/8/4K3 w - - 0 1',
      text: 'The *knight* jumps in an L: two squares one way, then one square to the side. It is the only piece that can jump over others.',
      marks: { circles: ['c6', 'e6', 'f5', 'f3', 'e2', 'c2', 'b3', 'b5'] },
    },
    {
      kind: 'collect',
      text: 'Two squares one way, one square to the side. *Collect all 3 stars* in as few jumps as you can.',
      piece: 'N',
      from: 'b1',
      targets: ['c3', 'd5', 'f6'],
      par: 3,
    },
    {
      kind: 'collect',
      text: 'Your knight is boxed in by pawns. No problem: it jumps right over them.',
      piece: 'N',
      from: 'a1',
      targets: ['c2', 'e3', 'g4'],
      blocked: ['a2', 'b2', 'b1'],
      par: 3,
    },
    {
      kind: 'move',
      fen: '4k3/8/8/2q5/8/3N4/8/4K3 w - - 0 1',
      line: ['d3c5'],
      text: 'The black queen is one knight jump away. Take it!',
      hint: 'Count two squares up and one to the left.',
      done: '[[Nxc5]]. Knights can win even the queen.',
    },
  ],
};

const queen: Lesson = {
  id: 'pieces/queen',
  unit: 'pieces',
  title: 'The queen',
  summary: 'The queen moves like a rook and a bishop.',
  minutes: 3,
  steps: [
    {
      kind: 'explain',
      fen: '4k3/8/8/8/3Q4/8/8/4K3 w - - 0 1',
      text: 'The *queen* moves like a rook *and* a bishop: straight lines and diagonals. That makes her the strongest piece.',
      marks: {
        arrows: [
          { from: 'd4', to: 'd8', tint: 'lime' },
          { from: 'd4', to: 'h4', tint: 'lime' },
          { from: 'd4', to: 'h8', tint: 'lime' },
          { from: 'd4', to: 'a1', tint: 'lime' },
        ],
      },
    },
    {
      kind: 'collect',
      text: 'Use straight lines and diagonals to *collect all 3 stars*.',
      piece: 'Q',
      from: 'd1',
      targets: ['d6', 'a3', 'f8'],
      par: 3,
    },
    {
      kind: 'collect',
      text: 'Pawns block two paths. Find the way around.',
      piece: 'Q',
      from: 'a1',
      targets: ['h8', 'h1'],
      blocked: ['d4', 'e1'],
      par: 3,
    },
    {
      kind: 'move',
      fen: '4k3/8/8/7r/8/8/8/3QK3 w - - 0 1',
      line: ['d1h5'],
      text: 'Take the rook with your queen.',
      hint: 'Look along the diagonal from your queen to the right.',
      done: '[[Qxh5]] wins the rook, and it is *check* too.',
    },
  ],
};

const king: Lesson = {
  id: 'pieces/king',
  unit: 'pieces',
  title: 'The king',
  summary: 'The king takes one step at a time.',
  minutes: 3,
  steps: [
    {
      kind: 'explain',
      fen: '4k3/8/8/8/3K4/8/8/8 w - - 0 1',
      text: 'The *king* steps one square in any direction. He is slow, but he is the most important piece: lose him and you lose the game.',
      marks: { circles: ['c3', 'c4', 'c5', 'd3', 'd5', 'e3', 'e4', 'e5'] },
    },
    {
      kind: 'collect',
      text: 'One step at a time. *Collect both stars*.',
      piece: 'K',
      from: 'e1',
      targets: ['e3', 'g3'],
      par: 4,
    },
    {
      kind: 'choose',
      fen: '8/8/8/3k4/8/3K4/8/8 w - - 0 1',
      text: 'Can the white king step to [[d4]], right next to the black king?',
      options: [
        {
          text: 'No, kings can never stand side by side',
          correct: true,
          why: 'Right. A king may never step onto a square the other king attacks.',
        },
        { text: 'Yes, any empty square is fine', why: 'Not here. The black king attacks d4, and a king can never walk into attack.' },
        { text: 'Yes, and it captures the black king', why: 'Kings are never captured. They just can not stand next to each other.' },
      ],
    },
    {
      kind: 'move',
      fen: '8/8/8/8/4k3/8/3n4/4K3 w - - 0 1',
      line: ['e1d2'],
      text: 'The king can capture too. Take the knight that nothing protects.',
      hint: 'The knight is one diagonal step away.',
      done: '[[Kxd2]]. The king captures just like he moves, one step.',
    },
  ],
};

const pawns: Lesson = {
  id: 'pieces/pawns',
  unit: 'pieces',
  title: 'Pawns',
  summary: 'Pawns march forward and promote.',
  minutes: 4,
  steps: [
    {
      kind: 'explain',
      fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1',
      text: 'A *pawn* moves straight forward one square. On its very first move it may go two. It never moves backward.',
      marks: { circles: ['e3', 'e4'] },
    },
    {
      kind: 'collect',
      text: 'March the pawn up the board to *collect both stars*.',
      piece: 'P',
      from: 'e2',
      targets: ['e4', 'e6'],
      par: 3,
    },
    {
      kind: 'move',
      fen: '4k3/8/8/8/3n4/4P3/8/4K3 w - - 0 1',
      line: ['e3d4'],
      text: 'Pawns move straight but *capture diagonally*, one square forward. Take the knight.',
      hint: 'The knight sits one square diagonally in front of your pawn.',
      done: '[[exd4]]. A pawn for a knight is a great swap.',
    },
    {
      kind: 'move',
      fen: '4k3/1P6/8/8/8/8/8/4K3 w - - 0 1',
      line: ['b7b8q'],
      text: 'A pawn that reaches the last row *promotes*: it turns into a new piece. Push it and pick a queen.',
      hint: 'Move the pawn to b8 and choose the queen.',
      wrong: {
        b7b8r: 'A rook works, but a queen is stronger. Pick the queen.',
        b7b8n: 'A knight is rarely the best choice. Pick the queen.',
        b7b8b: 'A bishop is weaker than a queen. Pick the queen.',
      },
      done: 'A new queen on [[b8]], and it gives check!',
    },
    {
      kind: 'choose',
      text: 'What can a pawn turn into when it promotes?',
      options: [
        { text: 'A queen, rook, bishop or knight', correct: true, why: 'Right. Most of the time you pick a queen, the strongest.' },
        { text: 'Only a queen', why: 'A queen is the usual pick, but a rook, bishop or knight are allowed too.' },
        { text: 'A second king', why: 'Never. Each side has exactly one king.' },
      ],
    },
  ],
};

export const piecesLessons: Lesson[] = [rook, bishop, knight, queen, king, pawns];
