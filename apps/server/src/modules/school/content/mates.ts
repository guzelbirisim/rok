import type { Lesson } from '@rok/shared';

/** Unit 3, Checkmate patterns. Written by us. */

const mateOrStalemate: Lesson = {
  id: 'mates/mate-or-stalemate',
  unit: 'mates',
  title: 'Checkmate or stalemate?',
  summary: 'Tell a win from a draw.',
  minutes: 4,
  steps: [
    {
      kind: 'explain',
      fen: 'k1Q5/8/1K6/8/8/8/8/8 b - - 0 1',
      text: '*Checkmate*: the king is in check and has no way out. The game is over and the attacker wins. Here the black king cannot escape the queen.',
      marks: { arrows: [{ from: 'c8', to: 'a8', tint: 'pink' }], bad: ['a8'] },
    },
    {
      kind: 'choose',
      fen: 'k7/2Q5/1K6/8/8/8/8/8 b - - 0 1',
      text: 'Black to move. Is this checkmate?',
      options: [
        { text: 'No, it is stalemate', correct: true, why: 'Right. Black is not in check but has no legal move. That is a draw.' },
        { text: 'Yes, Black lost', why: 'The black king is not in check, so it is not mate. With no moves at all, it is stalemate.' },
        { text: 'Black can still move the king', why: 'Every square around the king is attacked. Black has no move at all.' },
      ],
    },
    {
      kind: 'choose',
      text: 'Why does stalemate matter?',
      options: [
        { text: 'A winning game ends in a draw', correct: true, why: 'Right. Always leave the losing king a move until you give mate.' },
        { text: 'It wins the game', why: 'Stalemate is a draw, not a win.' },
        { text: 'It does not matter', why: 'It turns a won game into a draw, so it matters a lot.' },
      ],
    },
    {
      kind: 'move',
      fen: 'k7/8/1K6/8/8/8/8/2Q5 w - - 0 1',
      line: ['c1c8'],
      accept: 'any-mate',
      text: 'Now give *checkmate*. Be careful not to stalemate.',
      hint: 'Check the king along the back row.',
      wrong: { c1c7: 'Careful: Black has no moves but is not in check. That is stalemate, a draw.' },
      done: '[[Qc8#]]. Checkmate. The king has nowhere to go.',
    },
  ],
};

const backRank: Lesson = {
  id: 'mates/back-rank',
  unit: 'mates',
  title: 'Back-rank mate',
  summary: 'A king stuck behind its own pawns.',
  minutes: 4,
  steps: [
    {
      kind: 'explain',
      fen: '3R2k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1',
      text: 'The black king is boxed in by its own pawns. A rook on the *back rank* gives checkmate: the king cannot step forward.',
      marks: { arrows: [{ from: 'd8', to: 'g8', tint: 'pink' }], bad: ['f7', 'g7', 'h7'] },
    },
    {
      kind: 'move',
      fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
      line: ['d1d8'],
      accept: 'any-mate',
      text: 'Find the back-rank mate.',
      hint: 'Your rook can run all the way up the d-file.',
      done: '[[Rd8#]]. The pawns trap their own king.',
    },
    {
      kind: 'move',
      fen: 'r5k1/5ppp/8/8/8/8/4RPPP/4R1K1 w - - 0 1',
      line: ['e2e8', 'a8e8', 'e1e8'],
      text: 'Black guards the back rank with a rook. Two rooks beat one: check first, then take back with mate.',
      hint: 'Go to e8 with the front rook.',
      done: '[[Rxe8#]]. The second rook finishes the job.',
    },
    {
      kind: 'choose',
      text: 'How can you protect your own king from a back-rank mate?',
      options: [
        {
          text: 'Push a pawn in front of the king to make an escape square',
          correct: true,
          why: 'Right. A little gap like [[h3]] gives the king air.',
        },
        { text: 'Move all your pawns forward', why: 'One small gap is enough. Moving every pawn weakens your king.' },
        { text: 'Keep the king in the center', why: 'Castled kings are safer. Just give them one escape square.' },
      ],
    },
  ],
};

const queenMate: Lesson = {
  id: 'mates/queen-mate',
  unit: 'mates',
  title: 'Queen and king mate',
  summary: 'Push the king to the edge together.',
  minutes: 5,
  steps: [
    {
      kind: 'explain',
      fen: '7k/8/6K1/8/8/8/8/Q7 w - - 0 1',
      text: 'The queen cannot mate alone. Push the enemy king to the edge, bring your own king close, then the queen gives *checkmate* while your king guards the escape squares.',
      marks: { good: ['g7', 'h7'], circles: ['g6'] },
    },
    {
      kind: 'move',
      fen: '7k/8/6K1/8/8/8/8/Q7 w - - 0 1',
      line: ['a1a8'],
      accept: 'any-mate',
      text: 'Your king covers the squares in front. Mate with the queen.',
      hint: 'Check along the back row.',
      done: '[[Qa8#]]. Queen and king working together.',
    },
    {
      kind: 'choose',
      fen: 'k7/2Q5/1K6/8/8/8/8/8 b - - 0 1',
      text: 'White just played [[Qc7]]. What happened?',
      options: [
        {
          text: 'Stalemate, so the game is a draw',
          correct: true,
          why: 'Right. Black is not in check and has no move. Always leave the king a square until the mate.',
        },
        { text: 'Checkmate, White wins', why: 'The king is not in check, so it can not be mate.' },
        { text: 'Nothing, Black just moves', why: 'Black has no legal move at all. That is stalemate.' },
      ],
    },
    {
      kind: 'move',
      fen: '1k6/8/1K6/8/8/8/8/6Q1 w - - 0 1',
      line: ['g1g8'],
      accept: 'any-mate',
      text: 'Finish it. Find the checkmate.',
      hint: 'The back row again. Your king covers the row below.',
      done: '[[Qg8#]]. You know the basic queen mate.',
    },
    {
      kind: 'choose',
      text: 'Where does the losing king need to be for this mate?',
      options: [
        {
          text: 'On the edge of the board',
          correct: true,
          why: 'Right. On the edge it has fewer squares, so the queen and king can cover them all.',
        },
        { text: 'In the center', why: 'In the center the king has too many squares to escape to.' },
        { text: 'Anywhere at all', why: 'The queen and king need the edge to help them.' },
      ],
    },
  ],
};

const rookLadder: Lesson = {
  id: 'mates/rook-ladder',
  unit: 'mates',
  title: 'The rook ladder',
  summary: 'Two rooks walk the king off the board.',
  minutes: 4,
  steps: [
    {
      kind: 'explain',
      fen: '3k4/R7/8/8/8/8/8/1R4K1 w - - 0 1',
      text: 'Two rooks take turns like a *ladder*: one rook cuts the king off from a row, the other checks on the next row. Step by step the king is pushed to the edge.',
      marks: {
        arrows: [
          { from: 'a7', to: 'h7', tint: 'cyan' },
          { from: 'b1', to: 'b8', tint: 'lime' },
        ],
      },
    },
    {
      kind: 'move',
      fen: '3k4/R7/8/8/8/8/8/1R4K1 w - - 0 1',
      line: ['b1b8'],
      accept: 'any-mate',
      text: 'The rook on a7 blocks the row. Give mate with the other rook.',
      hint: 'Climb to the back row.',
      done: '[[Rb8#]]. The ladder reaches the top.',
    },
    {
      kind: 'move',
      fen: '4k3/8/R7/8/8/8/8/1R4K1 w - - 0 1',
      line: ['b1b7', 'e8f8', 'a6a8'],
      text: 'Climb the ladder: first cut off the 7th row, then mate on the 8th.',
      hint: 'Move the rook on b1 up to the 7th row.',
      done: '[[Rb7]] then [[Ra8#]]. Rung by rung.',
    },
    {
      kind: 'choose',
      text: 'What happens if the king walks up to one of your rooks?',
      options: [
        {
          text: 'Move that rook far away on the same row',
          correct: true,
          why: 'Right. Rooks are strong from far away, and the ladder keeps working.',
        },
        { text: 'Let the king take it', why: 'Never. Move the rook to the far side of the board instead.' },
        { text: 'Give up the ladder', why: 'No need. Slide the rook away along its row and carry on.' },
      ],
    },
  ],
};

const smothered: Lesson = {
  id: 'mates/smothered',
  unit: 'mates',
  title: 'Smothered mate',
  summary: 'A knight mates a king boxed in by its own pieces.',
  minutes: 4,
  steps: [
    {
      kind: 'explain',
      fen: '6rk/5Npp/8/8/8/8/8/6K1 b - - 0 1',
      text: 'In a *smothered mate* the king is surrounded by its own pieces. A knight checks it, and since knights jump, nothing can block.',
      marks: { arrows: [{ from: 'f7', to: 'h8', tint: 'pink' }], bad: ['g8', 'g7', 'h7'] },
    },
    {
      kind: 'move',
      fen: '6rk/6pp/8/4N3/8/8/8/6K1 w - - 0 1',
      line: ['e5f7'],
      accept: 'any-mate',
      text: 'Smother the king with your knight.',
      hint: 'Which knight jump reaches h8?',
      done: '[[Nf7#]]. Smothered!',
    },
    {
      kind: 'move',
      fen: '4r2k/6pp/7N/3Q4/8/8/8/6K1 w - - 0 1',
      line: ['d5g8', 'e8g8', 'h6f7'],
      text: 'The famous trick: give up your queen with check so the rook blocks its own king. Then the knight mates.',
      hint: 'Put your queen next to the king on g8. The knight protects it.',
      done: '[[Qg8+]] [[Rxg8]] [[Nf7#]]. A queen sacrifice for a smothered mate.',
    },
    {
      kind: 'choose',
      text: 'Why can nothing block a knight check?',
      options: [
        {
          text: 'The knight jumps, so there is no line to block',
          correct: true,
          why: 'Right. You can only move the king or capture the knight.',
        },
        { text: 'Knights are faster', why: 'Speed has nothing to do with it. Knights jump over squares.' },
        { text: 'Blocking is never allowed', why: 'You can block a rook, bishop or queen. Just not a knight.' },
      ],
    },
  ],
};

export const matesLessons: Lesson[] = [mateOrStalemate, backRank, queenMate, rookLadder, smothered];
