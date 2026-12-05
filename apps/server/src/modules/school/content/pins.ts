import type { Lesson } from '@rok/shared';

/** Unit 5, Pins and skewers. Written by us. */

const pins: Lesson = {
  id: 'pins/pins',
  unit: 'pins',
  title: /*i18n*/ 'What a pin is',
  summary: /*i18n*/ 'A piece that cannot move without losing something behind it.',
  minutes: 4,
  steps: [
    {
      kind: 'explain',
      fen: '4k3/8/2n5/1B6/8/8/8/4K3 b - - 0 1',
      text: /*i18n*/ 'The bishop attacks the knight, and the king hides behind it. The knight is *pinned*: if it moves, the king would be in check. That is against the rules.',
      marks: { arrows: [{ from: 'b5', to: 'e8', tint: 'pink' }], bad: ['c6'] },
    },
    {
      kind: 'choose',
      fen: '4k3/8/2n5/1B6/8/8/8/4K3 b - - 0 1',
      text: /*i18n*/ 'Can the black knight move?',
      options: [
        {
          text: /*i18n*/ 'No, the king would be in check',
          correct: true,
          why: /*i18n*/ 'Right. A piece pinned to the king may not move at all.',
        },
        { text: /*i18n*/ 'Yes, anywhere it likes', why: /*i18n*/ 'If it moved, the bishop would check the king. That is not allowed.' },
        { text: /*i18n*/ 'Only backward', why: /*i18n*/ 'Knights have no forward or backward. It simply may not move.' },
      ],
    },
    {
      kind: 'explain',
      fen: '3qk3/8/8/3n4/8/8/8/3RK3 b - - 0 1',
      text: /*i18n*/ 'A pin to the *queen* is different: the knight *may* move, but then the rook takes the queen. It is allowed, just very costly.',
      marks: { arrows: [{ from: 'd1', to: 'd8', tint: 'pink' }], bad: ['d5'] },
    },
    {
      kind: 'move',
      fen: '4k3/3n4/8/8/8/8/8/4KB2 w - - 0 1',
      line: ['f1b5'],
      text: /*i18n*/ 'Now you make a pin. Pin the knight to the king with your bishop.',
      hint: /*i18n*/ 'Find the diagonal that runs through the knight to the king.',
      done: /*i18n*/ '[[Bb5]]. The knight is stuck.',
    },
  ],
};

const pileUp: Lesson = {
  id: 'pins/pile-up',
  unit: 'pins',
  title: /*i18n*/ 'Pile up on a pin',
  summary: /*i18n*/ 'Attack a pinned piece again and again.',
  minutes: 4,
  steps: [
    {
      kind: 'explain',
      fen: '4k3/1p6/2n5/1B6/3P4/8/8/4K3 w - - 0 1',
      text: /*i18n*/ 'A pinned piece cannot run away. So attack it again, best with a pawn. It is stuck and falls.',
      marks: {
        arrows: [
          { from: 'b5', to: 'e8', tint: 'cyan' },
          { from: 'd4', to: 'd5', tint: 'lime' },
        ],
        bad: ['c6'],
      },
    },
    {
      kind: 'move',
      fen: '4k3/1p6/2n5/1B6/3P4/8/8/4K3 w - - 0 1',
      line: ['d4d5', 'e8f7', 'd5c6'],
      text: /*i18n*/ 'Attack the pinned knight with your pawn.',
      hint: /*i18n*/ 'One step forward and the pawn hits c6.',
      wrong: { b5c6: /*i18n*/ 'The b7 pawn takes back: just a trade. Win the knight with your pawn.' },
      done: /*i18n*/ '[[d5]], then [[dxc6]]. The knight could not escape, and you won it for a pawn.',
    },
    {
      kind: 'move',
      fen: '4k3/8/3p4/4n3/8/8/5P2/4R1K1 w - - 0 1',
      line: ['f2f4'],
      text: /*i18n*/ 'Your rook pins the knight. Attack it with a pawn instead of trading the rook.',
      hint: /*i18n*/ 'Push the f-pawn two squares.',
      wrong: { e1e5: /*i18n*/ 'The d6 pawn takes back. A rook for a knight is a bad trade.' },
      done: /*i18n*/ '[[f4]]. The pinned knight is lost.',
    },
    {
      kind: 'choose',
      text: /*i18n*/ 'What is the best piece to attack a pinned piece with?',
      options: [
        { text: /*i18n*/ 'A pawn, the cheapest piece', correct: true, why: /*i18n*/ 'Right. Even if it gets taken, you lose very little.' },
        { text: /*i18n*/ 'The queen', why: /*i18n*/ 'The queen might get traded. Use something cheaper.' },
        { text: /*i18n*/ 'The king', why: /*i18n*/ 'The king is slow and can easily walk into danger.' },
      ],
    },
  ],
};

const breakPin: Lesson = {
  id: 'pins/escape',
  unit: 'pins',
  title: /*i18n*/ 'Get out of a pin',
  summary: /*i18n*/ 'Break the pin before it costs you.',
  minutes: 4,
  steps: [
    {
      kind: 'explain',
      fen: '4k3/8/8/8/1b6/2N5/P7/2B1K3 w - - 0 1',
      text: /*i18n*/ 'Your knight is pinned to your king. Break the pin before your opponent piles up on it: kick the pinning piece, put a piece in between, or move the king.',
      marks: { arrows: [{ from: 'b4', to: 'e1', tint: 'pink' }], bad: ['c3'] },
    },
    {
      kind: 'move',
      fen: '4k3/8/8/8/1b6/2N5/P7/4K3 w - - 0 1',
      line: ['a2a3'],
      text: /*i18n*/ 'Kick the bishop away with a pawn.',
      hint: /*i18n*/ 'Your a-pawn can attack b4.',
      done: /*i18n*/ '[[a3]]. The bishop must decide: take the knight or leave.',
    },
    {
      kind: 'move',
      fen: '4k3/8/8/8/1b6/2N5/8/2B1K3 w - - 0 1',
      line: ['c1d2'],
      text: /*i18n*/ 'Put a piece between the bishop and your king.',
      hint: /*i18n*/ 'Your bishop can step into the line.',
      done: /*i18n*/ '[[Bd2]]. Now the knight is free to move again.',
    },
    {
      kind: 'choose',
      text: /*i18n*/ 'Which of these does NOT break a pin?',
      options: [
        {
          text: /*i18n*/ 'Moving the pinned piece away anyway',
          correct: true,
          why: /*i18n*/ 'Right. Pinned to the king it can not move, and pinned to the queen it loses the queen.',
        },
        { text: /*i18n*/ 'Kicking the pinning piece', why: /*i18n*/ 'That works: the pinner has to leave.' },
        { text: /*i18n*/ 'Stepping the king out of the line', why: /*i18n*/ 'That works: nothing hides behind the piece any more.' },
      ],
    },
  ],
};

const skewers: Lesson = {
  id: 'pins/skewers',
  unit: 'pins',
  title: /*i18n*/ 'Skewers',
  summary: /*i18n*/ 'A pin in reverse: the big piece is in front.',
  minutes: 4,
  steps: [
    {
      kind: 'explain',
      fen: '4q3/8/8/8/4k3/8/8/4R1K1 b - - 0 1',
      text: /*i18n*/ 'A *skewer* is a pin in reverse. The valuable piece stands in front. When it moves away, you take the piece behind it.',
      marks: { arrows: [{ from: 'e1', to: 'e8', tint: 'pink' }], bad: ['e4', 'e8'] },
    },
    {
      kind: 'move',
      fen: '4q3/8/8/8/4k3/8/8/R5K1 w - - 0 1',
      line: ['a1e1', 'e4d3', 'e1e8'],
      text: /*i18n*/ 'Check the king with your rook so the queen behind it falls.',
      hint: /*i18n*/ 'Put your rook on the same file as the king and queen.',
      done: /*i18n*/ '[[Re1+]], the king steps aside, [[Rxe8]].',
    },
    {
      kind: 'move',
      fen: 'r7/8/8/3k4/8/8/8/3BK3 w - - 0 1',
      line: ['d1f3', 'd5c5', 'f3a8'],
      text: /*i18n*/ 'A bishop can skewer too. Check the king and win the rook in the corner.',
      hint: /*i18n*/ 'Find the long diagonal through the king and the corner.',
      done: /*i18n*/ '[[Bf3+]] then [[Bxa8]].',
    },
    {
      kind: 'choose',
      text: /*i18n*/ 'What is the difference between a pin and a skewer?',
      options: [
        {
          text: /*i18n*/ 'In a skewer, the bigger piece is in front',
          correct: true,
          why: /*i18n*/ 'Right. It moves away and the smaller piece behind it falls.',
        },
        { text: /*i18n*/ 'Only bishops can skewer', why: /*i18n*/ 'Rooks and queens can skewer too: any piece that slides.' },
        { text: /*i18n*/ 'There is no difference', why: /*i18n*/ 'In a pin the bigger piece hides behind. In a skewer it is in front.' },
      ],
    },
  ],
};

const discovered: Lesson = {
  id: 'pins/discovered',
  unit: 'pins',
  title: /*i18n*/ 'Discovered attacks',
  summary: /*i18n*/ 'Move one piece to unleash another.',
  minutes: 5,
  steps: [
    {
      kind: 'explain',
      fen: '4q1k1/8/8/8/4N3/8/8/4R1K1 w - - 0 1',
      text: /*i18n*/ 'Your knight stands in front of your rook. Move the knight and the rook suddenly attacks the queen. That is a *discovered attack*: two pieces attack with one move.',
      marks: { arrows: [{ from: 'e1', to: 'e8', tint: 'cyan' }], circles: ['e4'] },
    },
    {
      kind: 'move',
      fen: '4q1k1/8/8/8/4N3/8/8/4R1K1 w - - 0 1',
      line: ['e4f6', 'g8g7', 'e1e8'],
      text: /*i18n*/ 'Move the knight with *check*, so Black has no time to save the queen.',
      hint: /*i18n*/ 'Which knight jump checks the king on g8?',
      wrong: { f6e8: /*i18n*/ 'That wins the queen too, but let the rook take: it is the piece the knight set free.' },
      done: /*i18n*/ '[[Nf6+]] opens the file, and [[Rxe8]] wins the queen.',
    },
    {
      kind: 'move',
      fen: '1q5k/8/8/8/3N4/8/1B6/6K1 w - - 0 1',
      line: ['d4c6', 'h8g8', 'c6b8'],
      text: /*i18n*/ 'Move the knight away from the long diagonal so your bishop gives check. Make the knight attack the queen while you do it.',
      hint: /*i18n*/ 'Which knight jump reaches a square that hits b8?',
      done: /*i18n*/ '[[Nc6+]] is a *discovered check*, and [[Nxb8]] wins the queen.',
    },
    {
      kind: 'choose',
      text: /*i18n*/ 'Why is a discovered check so strong?',
      options: [
        {
          text: /*i18n*/ 'The moving piece can attack anything while the other one checks',
          correct: true,
          why: /*i18n*/ 'Right. The opponent must answer the check and loses whatever the moving piece hits.',
        },
        { text: /*i18n*/ 'It can not be answered at all', why: /*i18n*/ 'It can, like any check. But only the check gets answered.' },
        { text: /*i18n*/ 'It is a draw', why: /*i18n*/ 'Not at all. It usually wins material.' },
      ],
    },
  ],
};

export const pinsLessons: Lesson[] = [pins, pileUp, breakPin, skewers, discovered];
