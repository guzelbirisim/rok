import type { Lesson } from '@rok/shared';

/** Unit 2, Captures and check. Written by us. */

const taking: Lesson = {
  id: 'captures/taking',
  unit: 'captures',
  title: 'Taking pieces',
  summary: 'Land on an enemy piece to capture it.',
  minutes: 3,
  steps: [
    {
      kind: 'explain',
      fen: '4k3/8/8/3p4/8/8/8/3RK3 w - - 0 1',
      text: 'To *capture*, move your piece onto a square with an enemy piece. The enemy piece leaves the board and yours takes its place.',
      marks: { arrows: [{ from: 'd1', to: 'd5', tint: 'lime' }], bad: ['d5'] },
    },
    {
      kind: 'move',
      fen: '4k3/8/1b6/8/8/8/8/1R2K3 w - - 0 1',
      line: ['b1b6'],
      text: 'Capture the bishop with your rook.',
      hint: 'Your rook and the bishop are on the same file.',
      done: '[[Rxb6]]. Clean and free.',
    },
    {
      kind: 'move',
      fen: '4k3/8/4p3/1n3p2/3N4/8/8/4K3 w - - 0 1',
      line: ['d4b5'],
      text: 'Your knight can take two things. One is *free*, the other gets taken back. Grab the free one.',
      hint: 'Which black piece has nothing guarding it?',
      wrong: { d4f5: 'The e6 pawn takes your knight back. You gave a knight for a pawn.' },
      done: '[[Nxb5]]. Nothing can take your knight back, so the knight is simply won.',
    },
    {
      kind: 'choose',
      text: 'Before you capture, what should you check?',
      options: [
        { text: 'Whether the enemy can take my piece back', correct: true, why: 'Right. A capture is only free if nothing takes back.' },
        { text: 'Nothing, captures are always good', why: 'Not always. If your queen takes a pawn and gets taken, you lose a lot.' },
        { text: 'Whether my piece is pretty', why: 'Ha. Look at what guards the square instead.' },
      ],
    },
  ],
};

const values: Lesson = {
  id: 'captures/values',
  unit: 'captures',
  title: 'Piece values',
  summary: 'Pawn 1, knight 3, bishop 3, rook 5, queen 9.',
  minutes: 4,
  steps: [
    {
      kind: 'explain',
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      text: 'Pieces have rough points: pawn *1*, knight *3*, bishop *3*, rook *5*, queen *9*. The king is priceless. Count them to see who is ahead in *material*.',
    },
    {
      kind: 'choose',
      text: 'You can give your knight to win a rook. Is that a good trade?',
      options: [
        { text: 'Yes, I give 3 and get 5', correct: true, why: 'Right. You come out 2 points ahead.' },
        { text: 'No, knights are worth more', why: 'A knight is about 3, a rook about 5. Take the rook.' },
        { text: 'It is exactly even', why: 'Not quite: 3 for 5 leaves you 2 points up.' },
      ],
    },
    {
      kind: 'move',
      fen: '3qk3/8/8/8/8/8/8/3RK3 w - - 0 1',
      line: ['d1d8', 'e8d8'],
      text: 'The king will take back, but trade your rook for the queen anyway.',
      hint: 'Your rook and the queen share the d-file.',
      done: 'You gave *5* and got *9*. That is a great trade.',
    },
    {
      kind: 'choose',
      text: 'Which trade is fair, with nobody winning material?',
      options: [
        { text: 'A bishop for a knight', correct: true, why: 'Right. Both are worth about 3.' },
        { text: 'A queen for a rook', why: 'That loses 4 points: 9 for 5.' },
        { text: 'A rook for a pawn', why: 'That loses 4 points: 5 for 1.' },
      ],
    },
  ],
};

const check: Lesson = {
  id: 'captures/check',
  unit: 'captures',
  title: 'Check',
  summary: 'Three ways out: move, block or capture.',
  minutes: 4,
  steps: [
    {
      kind: 'explain',
      fen: '4k3/8/8/8/8/8/8/r6K w - - 0 1',
      text: 'When a king is attacked, it is in *check*. You must get out right away, in one of three ways: *move* the king, *block* the attack, or *capture* the attacker.',
      marks: { arrows: [{ from: 'a1', to: 'h1', tint: 'pink' }], bad: ['h1'] },
    },
    {
      kind: 'move',
      fen: '4k3/8/8/8/8/8/6P1/r6K w - - 0 1',
      line: ['h1h2'],
      text: 'Way one: *move* the king to a safe square.',
      hint: 'Step off the first row.',
      done: '[[Kh2]]. The rook no longer reaches the king.',
    },
    {
      kind: 'move',
      fen: '4k3/8/8/8/3R4/8/5PPP/r5K1 w - - 0 1',
      line: ['d4d1'],
      text: 'Way two: *block*. Put a piece between the rook and your king.',
      hint: 'Your rook can drop down to the first row.',
      done: '[[Rd1]] stands in the way, so the check is gone.',
    },
    {
      kind: 'move',
      fen: '4k3/8/8/8/3B4/8/5PPP/r5K1 w - - 0 1',
      line: ['d4a1'],
      text: 'Way three: *capture* the piece giving check.',
      hint: 'Your bishop sees the rook along the long diagonal.',
      done: '[[Bxa1]]. No attacker, no check.',
    },
    {
      kind: 'choose',
      text: 'Your king is in check. Which of these is never allowed?',
      options: [
        { text: 'Ignore it and move something else', correct: true, why: 'Right. A check must be answered on the spot.' },
        { text: 'Block with a piece', why: 'Blocking is one of the three ways out.' },
        { text: 'Capture the attacker', why: 'Capturing is one of the three ways out.' },
      ],
    },
  ],
};

const hanging: Lesson = {
  id: 'captures/hanging',
  unit: 'captures',
  title: "Don't hang your pieces",
  summary: 'Attacked and not defended means lost.',
  minutes: 4,
  steps: [
    {
      kind: 'explain',
      fen: '4k3/8/8/6p1/5B2/2N5/1P6/6K1 w - - 0 1',
      text: 'A piece is *hanging* when the enemy attacks it and nothing of yours protects it. The knight on [[c3]] is guarded by a pawn. The bishop on [[f4]] is not.',
      marks: { good: ['c3'], bad: ['f4'], arrows: [{ from: 'g5', to: 'f4', tint: 'pink' }] },
    },
    {
      kind: 'move',
      fen: '4k3/8/2p5/3n4/6b1/8/8/3QK3 w - - 0 1',
      line: ['d1g4'],
      text: 'Black left a piece hanging. Take it with your queen.',
      hint: 'One black piece has no pawn next to it.',
      wrong: { d1d5: 'The c6 pawn takes your queen. Never trade a queen for a knight.' },
      done: '[[Qxg4]]. Nothing can take back, so the bishop is yours.',
    },
    {
      kind: 'choose',
      fen: '4k3/8/8/2n5/8/3B4/3P4/4K3 w - - 0 1',
      text: 'Which white piece is attacked and not protected?',
      options: [
        { text: 'The bishop on d3', correct: true, why: 'Right. The knight attacks it and nothing guards it.' },
        { text: 'The pawn on d2', why: 'Nothing attacks the pawn right now.' },
        { text: 'The king on e1', why: 'The king is not in check.' },
      ],
    },
    {
      kind: 'choose',
      text: 'One of your pieces is hanging. What can you do?',
      options: [
        {
          text: 'Move it to safety or protect it',
          correct: true,
          why: 'Right. Before every move, ask: is anything of mine hanging?',
        },
        { text: 'Hope the opponent does not see it', why: 'Opponents usually see free pieces. Save it.' },
        { text: 'Nothing, pieces cannot be saved', why: 'They can: move them or guard them.' },
      ],
    },
  ],
};

const special: Lesson = {
  id: 'captures/special',
  unit: 'captures',
  title: 'Castling and en passant',
  summary: 'Two special moves every player needs.',
  minutes: 5,
  steps: [
    {
      kind: 'explain',
      fen: 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1',
      text: '*Castling* moves two pieces at once: the king steps two squares toward a rook, and the rook hops to the other side of the king. It keeps your king safe.',
      marks: {
        arrows: [
          { from: 'e1', to: 'g1', tint: 'lime' },
          { from: 'h1', to: 'f1', tint: 'cyan' },
        ],
      },
    },
    {
      kind: 'move',
      fen: 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1',
      line: ['e1g1'],
      text: 'Castle on the short side: move your king two squares to the right.',
      hint: 'Drag the king from e1 to g1. The rook follows on its own.',
      wrong: { e1c1: 'That is castling on the long side. It is legal, but this time go short, to the right.' },
      done: '[[O-O]]. King tucked away, rook in the middle.',
    },
    {
      kind: 'explain',
      fen: 'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3',
      text: 'Black just pushed a pawn two squares, right past your pawn on [[e5]]. For one move only, you may take it *en passant*: as if it had moved just one square.',
      marks: { arrows: [{ from: 'e5', to: 'd6', tint: 'lime' }], bad: ['d5'] },
    },
    {
      kind: 'move',
      fen: 'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3',
      line: ['e5d6'],
      text: 'Take the d5 pawn en passant.',
      hint: 'Your pawn moves diagonally to d6, behind the black pawn.',
      done: '[[exd6]]. The pawn on d5 is gone.',
    },
    {
      kind: 'choose',
      text: 'When can you NOT castle?',
      options: [
        { text: 'When your king is in check', correct: true, why: 'Right. Also not if the king or that rook has moved before.' },
        { text: 'After move 10', why: 'There is no move limit. You can castle late too.' },
        { text: 'When the queen is still home', why: 'The queen does not matter, only the squares between king and rook.' },
      ],
    },
  ],
};

export const capturesLessons: Lesson[] = [taking, values, check, hanging, special];
