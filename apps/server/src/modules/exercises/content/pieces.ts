import type { PiecesLevel } from '@rok/shared';

/** Good and bad pieces, written by Rok: 5 levels of 6 composed positions. Level n is PIECES[n - 1]. */

const BAD_BISHOP = '6k1/2pbp1p1/1p3p1p/p3P3/3P1P2/2P3P1/PP5P/2B3K1 w - - 0 30';
const KNIGHT_VS_BISHOP = '8/3b1k2/p7/1p1p1p1p/1P1N3P/P3P1P1/5K2/8 w - - 0 40';
const OUTPOST = '6k1/1p3ppp/p2p4/n2N4/4P3/8/PP3PPP/6K1 w - - 0 25';
const OPEN_FILES = 'r5k1/pp3ppp/8/4p3/4P3/8/PP3PPP/R5K1 w - - 0 25';
const LAZY_ROOK = 'r4rk1/pp3ppp/2n5/8/3P4/5N2/PP3PPP/R3R1K1 w - - 0 15';
const RIM_KNIGHT = '6k1/pp3ppp/2p1p3/3p4/3P4/2P1P2N/PP3PPP/6K1 w - - 0 20';
const KING_ENDING = '8/5pkp/6p1/8/8/6P1/5PKP/8 w - - 0 40';

export const PIECES: readonly PiecesLevel[] = [
  {
    level: 1,
    title: /*i18n*/ 'Good and bad bishops',
    intro: /*i18n*/ 'A bishop is bad when its own pawns stand on its color and block its roads.',
    steps: [
      {
        kind: 'choose',
        text: /*i18n*/ 'Which bishop is the bad one?',
        fen: BAD_BISHOP,
        marks: { circles: ['c1', 'd7'] },
        options: [
          {
            text: /*i18n*/ "White's bishop on c1",
            correct: true,
            why: /*i18n*/ 'Its own pawns on c3, d4, e5 and f4 sit on dark squares and block it.',
          },
          {
            text: /*i18n*/ "Black's bishop on d7",
            why: /*i18n*/ "Black's pawns are on dark squares, so this light-squared bishop has open roads.",
          },
        ],
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'Where should your pawns stand to help your bishop?',
        fen: BAD_BISHOP,
        options: [
          {
            text: /*i18n*/ 'On the other color from the bishop',
            correct: true,
            why: /*i18n*/ 'Then the pawns hold one color and the bishop covers the other.',
          },
          {
            text: /*i18n*/ 'On the same color, to protect them',
            why: /*i18n*/ 'They get protection, but the bishop gets locked in behind them.',
          },
          { text: /*i18n*/ 'It does not matter', why: /*i18n*/ 'It matters a lot: it decides whether the bishop can move at all.' },
        ],
      },
      {
        kind: 'move',
        text: /*i18n*/ 'Your bishop is stuck behind its pawns. Get it outside the chain.',
        fen: '6k1/pp3ppp/2p1p3/3pP3/3P4/2P5/PP3PPP/2B3K1 w - - 0 25',
        line: ['c1g5'],
        hint: /*i18n*/ 'Slide it along the diagonal to [[g5]].',
        done: /*i18n*/ 'Now the bishop stands in front of its pawns and actually does something.',
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'Who stands better?',
        fen: KNIGHT_VS_BISHOP,
        marks: { good: ['d4'], bad: ['d7'] },
        options: [
          {
            text: /*i18n*/ 'White',
            correct: true,
            why: /*i18n*/ "The knight has a safe square on d4, and Black's bishop is stuck behind pawns on light squares.",
          },
          { text: /*i18n*/ 'Black', why: /*i18n*/ 'A bishop is usually as strong as a knight, but this one has nowhere to go.' },
          { text: /*i18n*/ 'Equal', why: /*i18n*/ 'Material is equal, but the pieces are not.' },
        ],
      },
      {
        kind: 'choose',
        text: /*i18n*/ "In this French Defense, is Black's bishop on c8 good or bad?",
        fen: 'rnbqkbnr/ppp2ppp/4p3/3pP3/3P4/8/PPP2PPP/RNBQKBNR b KQkq - 0 3',
        marks: { circles: ['c8'] },
        options: [
          { text: /*i18n*/ 'Bad', correct: true, why: /*i18n*/ 'Its own pawns on e6 and d5 stand on light squares right in its way.' },
          { text: /*i18n*/ 'Good', why: /*i18n*/ "Look at e6 and d5: both block the bishop's diagonals." },
        ],
      },
      {
        kind: 'move',
        text: /*i18n*/ 'You are Black. Make room to bring the bad bishop out via b7 or a6.',
        fen: 'rnbqkbnr/ppp2ppp/4p3/3pP3/3P4/8/PPP2PPP/RNBQKBNR b KQkq - 0 3',
        line: ['b7b6'],
        hint: /*i18n*/ 'Push the b-pawn one square to [[b6]].',
        done: /*i18n*/ "Next the bishop can go to a6 and offer to trade itself for White's good bishop.",
      },
    ],
  },
  {
    level: 2,
    title: /*i18n*/ 'Knights and outposts',
    intro: /*i18n*/ 'An outpost is a square no enemy pawn can ever attack. A knight there is a monster.',
    steps: [
      {
        kind: 'choose',
        text: /*i18n*/ 'Which knight is better?',
        fen: OUTPOST,
        options: [
          { text: /*i18n*/ 'The white knight on d5', correct: true, why: /*i18n*/ 'No black pawn can ever attack d5, and e4 defends it.' },
          { text: /*i18n*/ 'The black knight on a5', why: /*i18n*/ 'On the edge a knight controls only a few squares.' },
        ],
      },
      {
        kind: 'move',
        text: /*i18n*/ 'Bring your knight to its outpost.',
        fen: '6k1/1p3ppp/p2p4/n7/4P3/2N5/PP3PPP/6K1 w - - 0 24',
        line: ['c3d5'],
        hint: /*i18n*/ 'Jump to [[d5]].',
        done: /*i18n*/ 'On d5 the knight is safe forever and hits squares all over the board.',
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'What makes d5 an outpost?',
        fen: OUTPOST,
        marks: { good: ['d5'] },
        options: [
          {
            text: /*i18n*/ 'No black pawn can attack it, and a white pawn defends it',
            correct: true,
            why: /*i18n*/ 'Black has no c- or e-pawn left to chase the knight away.',
          },
          {
            text: /*i18n*/ 'It is in the center',
            why: /*i18n*/ 'Central helps, but a square is an outpost only if enemy pawns cannot hit it.',
          },
          { text: /*i18n*/ 'It is close to the enemy king', why: /*i18n*/ "That's nice to have, but it isn't what makes an outpost." },
        ],
      },
      {
        kind: 'move',
        text: /*i18n*/ 'You are Black. Knights on the rim are dim. Bring yours back to the center.',
        fen: '6k1/1p3ppp/p2p4/n2N4/4P3/8/PP3PPP/6K1 b - - 0 25',
        line: ['a5c6'],
        hint: /*i18n*/ 'From a5 the knight can jump back to [[c6]].',
        done: /*i18n*/ 'On c6 the knight guards key squares instead of staring at the edge.',
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'The center is locked by pawns. Which minor piece do you want?',
        fen: KNIGHT_VS_BISHOP,
        options: [
          { text: /*i18n*/ 'A knight', correct: true, why: /*i18n*/ 'Knights jump over pawns. Bishops need open diagonals.' },
          { text: /*i18n*/ 'A bishop', why: /*i18n*/ 'In a closed position the pawns block the bishop’s diagonals.' },
        ],
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'Which knight is worse?',
        fen: '6k1/pp4pp/4p2n/3pNp2/3P1P2/8/PP4PP/6K1 w - - 0 25',
        options: [
          {
            text: /*i18n*/ 'The black knight on h6',
            correct: true,
            why: /*i18n*/ 'It sits on the edge with nothing to do, while White’s knight rules from e5.',
          },
          {
            text: /*i18n*/ 'The white knight on e5',
            why: /*i18n*/ 'No black pawn can ever kick it from e5. It is the best piece on the board.',
          },
        ],
      },
    ],
  },
  {
    level: 3,
    title: /*i18n*/ 'Active and passive rooks',
    intro: /*i18n*/ 'Rooks want open files and the 7th rank. A rook that only guards a pawn is passive.',
    steps: [
      {
        kind: 'choose',
        text: /*i18n*/ "Where does White's rook belong?",
        fen: OPEN_FILES,
        options: [
          {
            text: /*i18n*/ 'On an open file, like the d-file',
            correct: true,
            why: /*i18n*/ 'With no pawns in the way the rook can reach deep into Black’s camp.',
          },
          { text: /*i18n*/ 'On a1, where it is', why: /*i18n*/ 'In the corner it does nothing.' },
          { text: /*i18n*/ 'On e1, behind its own pawn', why: /*i18n*/ 'The e4-pawn blocks the rook there.' },
        ],
      },
      {
        kind: 'move',
        text: /*i18n*/ 'Take the open file first.',
        fen: OPEN_FILES,
        line: ['a1d1'],
        hint: /*i18n*/ 'Put the rook on [[d1]].',
        done: /*i18n*/ 'The d-file belongs to White now.',
      },
      {
        kind: 'move',
        text: /*i18n*/ 'Your rook owns the d-file. Go to the 7th rank.',
        fen: 'r5k1/pp3ppp/8/4p3/4P3/8/PP3PPP/3R2K1 w - - 0 26',
        line: ['d1d7'],
        hint: /*i18n*/ 'Go all the way to [[d7]].',
        done: /*i18n*/ 'A rook on the 7th rank eats pawns and boxes in the king.',
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'Which rook is passive?',
        fen: 'r5k1/p1R2ppp/8/8/8/8/5PPP/6K1 w - - 0 30',
        options: [
          {
            text: /*i18n*/ "Black's rook on a8",
            correct: true,
            why: /*i18n*/ 'It is tied to guarding the a7-pawn and cannot do anything else.',
          },
          {
            text: /*i18n*/ "White's rook on c7",
            why: /*i18n*/ 'It sits on the 7th rank, attacking pawns. That is as active as a rook gets.',
          },
        ],
      },
      {
        kind: 'move',
        text: /*i18n*/ 'Put your rook behind your passed pawn.',
        fen: '1r4k1/5ppp/8/P7/8/8/5PPP/3R2K1 w - - 0 30',
        line: ['d1a1'],
        hint: /*i18n*/ 'Go to [[a1]], behind the a-pawn.',
        done: /*i18n*/ 'Behind the pawn the rook gets stronger with every step the pawn takes.',
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'White has both rooks on the open c-file. What does that do?',
        fen: '2r3k1/pp3ppp/4p3/8/8/4P3/PPR2PPP/2R3K1 w - - 0 25',
        options: [
          {
            text: /*i18n*/ 'They back each other up, so the file is White’s',
            correct: true,
            why: /*i18n*/ 'Doubled rooks are twice as strong on a file, and Black’s rook cannot fight both.',
          },
          { text: /*i18n*/ 'Nothing, one would be enough', why: /*i18n*/ 'One rook can be challenged and traded. Two win the file.' },
        ],
      },
    ],
  },
  {
    level: 4,
    title: /*i18n*/ 'Good trades and bad trades',
    intro: /*i18n*/ 'Trade your bad pieces for their good ones, and keep the pieces that work.',
    steps: [
      {
        kind: 'choose',
        text: /*i18n*/ 'You are Black with the bad bishop. Which trade would you love?',
        fen: '8/3b1k2/p7/1p1p1p1p/1P1N3P/P3P1P1/5K2/8 b - - 0 40',
        options: [
          { text: /*i18n*/ 'My bishop for that knight', correct: true, why: /*i18n*/ 'You swap your worst piece for White’s best one.' },
          { text: /*i18n*/ 'A pawn for nothing', why: /*i18n*/ 'Giving pawns away doesn’t fix the bad bishop.' },
          { text: /*i18n*/ 'No trade at all', why: /*i18n*/ 'Waiting leaves White with a better piece forever.' },
        ],
      },
      {
        kind: 'move',
        text: /*i18n*/ "Your bishop is hemmed in and Black's knight on d5 is a monster. Swap them.",
        fen: '6k1/pp3ppp/2p1p3/3n4/8/1B1P1P2/P1P3PP/6K1 w - - 0 25',
        line: ['b3d5'],
        hint: /*i18n*/ 'Take the knight with [[Bxd5]].',
        done: /*i18n*/ 'Your worst piece is gone and so is their best.',
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'You are a rook ahead. Trade pieces or keep them?',
        options: [
          {
            text: /*i18n*/ 'Trade pieces',
            correct: true,
            why: /*i18n*/ 'Every trade makes your extra rook count for more and leaves fewer tricks for them.',
          },
          { text: /*i18n*/ 'Keep them', why: /*i18n*/ 'With many pieces on the board, the weaker side has more chances to swindle.' },
        ],
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'You have the two bishops in an open position. Trade one for a knight?',
        options: [
          {
            text: /*i18n*/ 'No, keep the pair',
            correct: true,
            why: /*i18n*/ 'Two bishops on open lines cover both colors and are very strong together.',
          },
          { text: /*i18n*/ 'Yes, trades are always good', why: /*i18n*/ 'Trades are good only when you give up the weaker piece.' },
        ],
      },
      {
        kind: 'move',
        text: /*i18n*/ "Black's best piece is the knight on e4. Remove it.",
        fen: '6k1/pp4pp/2p5/3p1p2/3Pn3/2N1P3/PP3PPP/6K1 w - - 0 20',
        line: ['c3e4'],
        hint: /*i18n*/ 'Take it with the knight: [[Nxe4]].',
        done: /*i18n*/ 'After the trade, Black has no piece left on that strong square.',
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'Your king is safe and theirs is open. Trade queens?',
        options: [
          { text: /*i18n*/ 'No, keep the queens', correct: true, why: /*i18n*/ 'Your queen is what makes their open king a problem.' },
          {
            text: /*i18n*/ 'Yes, to be safe',
            why: /*i18n*/ 'Then their bad king stops mattering. Trade when you are defending, not attacking.',
          },
        ],
      },
    ],
  },
  {
    level: 5,
    title: /*i18n*/ 'Improve your worst piece',
    intro: /*i18n*/ 'When there is nothing to attack, find your worst piece and make it better.',
    steps: [
      {
        kind: 'choose',
        text: /*i18n*/ 'Which white piece does the least?',
        fen: LAZY_ROOK,
        options: [
          {
            text: /*i18n*/ 'The rook on a1',
            correct: true,
            why: /*i18n*/ 'It sits in the corner behind its own pawns. The c-file is open and waiting.',
          },
          { text: /*i18n*/ 'The rook on e1', why: /*i18n*/ 'It already stands on the open e-file.' },
          { text: /*i18n*/ 'The knight on f3', why: /*i18n*/ 'It is developed and guards d4. Not the worst.' },
        ],
      },
      {
        kind: 'move',
        text: /*i18n*/ 'Improve it: bring the rook to the open c-file.',
        fen: LAZY_ROOK,
        line: ['a1c1'],
        hint: /*i18n*/ 'Go to [[c1]].',
        done: /*i18n*/ 'Both rooks now stand on open files.',
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'Your knight on h3 does nothing. Where should it head?',
        fen: RIM_KNIGHT,
        options: [
          { text: /*i18n*/ 'To f4, toward the center', correct: true, why: /*i18n*/ 'From f4 it eyes e6 and d5 and can reach d3 next.' },
          { text: /*i18n*/ 'Stay on h3', why: /*i18n*/ 'On the edge it controls only four squares.' },
          { text: /*i18n*/ 'To g5, near the king', why: /*i18n*/ 'From g5 it is easily kicked by ...h6 and does nothing.' },
        ],
      },
      {
        kind: 'move',
        text: /*i18n*/ 'Bring the knight back into play.',
        fen: RIM_KNIGHT,
        line: ['h3f4'],
        hint: /*i18n*/ 'Jump to [[f4]].',
        done: /*i18n*/ 'The knight joins the game.',
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'Only kings and pawns are left. Tuck your king away or bring it out?',
        fen: KING_ENDING,
        options: [
          { text: /*i18n*/ 'Bring it to the center', correct: true, why: /*i18n*/ 'In an endgame the king is a strong piece. Use it.' },
          {
            text: /*i18n*/ 'Keep it safe in the corner',
            why: /*i18n*/ 'With no queens there is no mate to fear. A hiding king is a wasted piece.',
          },
        ],
      },
      {
        kind: 'move',
        text: /*i18n*/ 'March the king toward the center.',
        fen: KING_ENDING,
        line: ['g2f3'],
        hint: /*i18n*/ 'Step to [[f3]].',
        done: /*i18n*/ 'The king heads for the center, where it can help the pawns.',
      },
    ],
  },
];
