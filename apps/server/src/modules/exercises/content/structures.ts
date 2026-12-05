import type { StructureLevel } from '@rok/shared';

/**
 * Pawn structures, written by Rok. Model positions are composed by us or reached by standard opening
 * moves (facts). Level n is STRUCTURES[n - 1].
 */

const IQP = 'r1bq1rk1/pp2bppp/2n1pn2/8/3P4/2NB1N2/PP3PPP/R1BQ1RK1 w - - 0 10';
const HANGING = 'r2q1rk1/p3bppp/bp2pn2/8/2PP4/P1N2N2/4BPPP/R2Q1RK1 w - - 0 14';
const CARLSBAD = 'r1bq1rk1/pp1nbppp/2p2n2/3p4/3P4/2NBPN2/PPQ2PPP/R1B2RK1 w - - 0 10';
// 1.e4 e6 2.d4 d5 3.e5 c5 4.c3 Nc6 5.Nf3 Qb6 6.Be2
const FRENCH = 'r1b1kbnr/pp3ppp/1qn1p3/2ppP3/3P4/2P2N2/PP2BPPP/RNBQK2R b KQkq - 4 6';
// 1.d4 Nf6 2.c4 e6 3.Nc3 Bb4 4.a3 Bxc3+ 5.bxc3 c5 6.e3 Nc6 7.Bd3 O-O 8.Ne2 b6
const NIMZO = 'r1bq1rk1/p2p1ppp/1pn1pn2/2p5/2PP4/P1PBP3/4NPPP/R1BQK2R w KQ - 0 9';

export const STRUCTURES: readonly StructureLevel[] = [
  {
    level: 1,
    title: /*i18n*/ "The isolated queen's pawn",
    intro: /*i18n*/ "White's d-pawn has no pawns beside it. That gives White space and active pieces, and gives Black a target.",
    fen: IQP,
    marks: { good: ['c5', 'e5'], bad: ['d5'], circles: ['d4'] },
    legend: [
      { mark: 'good', text: /*i18n*/ "Outposts for White's knights" },
      { mark: 'bad', text: /*i18n*/ "Black's blockade square" },
      { mark: 'circle', text: /*i18n*/ 'The isolated pawn' },
    ],
    wants: {
      white: [
        /*i18n*/ 'A knight on e5, then attack the king',
        /*i18n*/ 'Keep pieces on the board',
        /*i18n*/ 'Push d5 at the right moment to open lines',
      ],
      black: [
        /*i18n*/ 'Put a piece on d5 to stop the pawn',
        /*i18n*/ 'Trade pieces: the pawn gets weaker in an endgame',
        /*i18n*/ 'Pile up on d4 with rooks',
      ],
    },
    steps: [
      {
        kind: 'choose',
        text: /*i18n*/ 'Which square is the best home for a White knight?',
        fen: IQP,
        options: [
          { text: 'e5', correct: true, why: /*i18n*/ 'No black pawn can chase it from e5, and from there it eyes f7 and c6.' },
          { text: 'b5', why: /*i18n*/ 'From b5 the knight is far from the king and does very little.' },
          { text: 'h4', why: /*i18n*/ 'A knight on the edge controls only half as many squares.' },
        ],
      },
      {
        kind: 'move',
        text: /*i18n*/ 'Put your knight on its outpost.',
        fen: IQP,
        line: ['f3e5'],
        hint: /*i18n*/ 'The knight on f3 is one jump away from [[e5]].',
        done: /*i18n*/ 'The knight sits on e5, and no black pawn can kick it away.',
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'You are Black. Where do you want a piece, to stop the pawn?',
        fen: IQP,
        options: [
          { text: 'd5', correct: true, why: /*i18n*/ 'A piece on d5 blocks the pawn, and no white pawn can chase it away.' },
          { text: 'd6', why: /*i18n*/ 'From d6 a piece blocks nothing: the pawn can still advance to d5.' },
          { text: 'c4', why: /*i18n*/ "c4 is far from the pawn and doesn't stop it moving." },
        ],
      },
      {
        kind: 'move',
        text: /*i18n*/ 'You are Black. Blockade the pawn with your knight.',
        fen: 'r1bq1rk1/pp2bppp/2n1pn2/8/3P4/2NB1N2/PP3PPP/R1BQR1K1 b - - 1 10',
        line: ['f6d5'],
        hint: /*i18n*/ 'The knight on f6 can jump straight to [[d5]].',
        done: /*i18n*/ 'The knight blocks the pawn and is safe from pawn attacks.',
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'All the minor pieces and queens are gone. Who is happier?',
        fen: '3r2k1/pp3ppp/4p3/8/3P4/8/PP3PPP/3R2K1 w - - 0 25',
        options: [
          {
            text: /*i18n*/ 'Black',
            correct: true,
            why: /*i18n*/ 'With few pieces left, White has no attack, and the d4-pawn is just a weak pawn Black can win.',
          },
          {
            text: /*i18n*/ 'White',
            why: /*i18n*/ "White's space mattered while there were pieces to use it. Now the pawn only needs defending.",
          },
          { text: /*i18n*/ 'Nobody, the pawn does not matter', why: /*i18n*/ 'It does: an isolated pawn is much weaker in an endgame.' },
        ],
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'When is the push d4-d5 a good idea for White?',
        fen: IQP,
        options: [
          {
            text: /*i18n*/ 'When White’s pieces are ready to use the lines it opens',
            correct: true,
            why: /*i18n*/ 'The push trades the weak pawn and opens the center for pieces that are already aimed there.',
          },
          {
            text: /*i18n*/ 'As early as possible',
            why: /*i18n*/ 'Pushed too soon, the pawn is simply traded and White has nothing to show for it.',
          },
          { text: /*i18n*/ 'Never', why: /*i18n*/ "It's White's main way to free the position, so it's often exactly right." },
        ],
      },
    ],
    play: { fen: IQP },
  },
  {
    level: 2,
    title: /*i18n*/ 'Hanging pawns',
    intro:
      /*i18n*/ 'White has two pawns side by side on c4 and d4 with no pawns next to them. Together they are strong; split up, they are weak.',
    fen: HANGING,
    marks: { circles: ['c4', 'd4'], good: ['d5'], bad: ['b5', 'e5'] },
    legend: [
      { mark: 'circle', text: /*i18n*/ 'The hanging pawns' },
      { mark: 'good', text: /*i18n*/ "White's push to open lines" },
      { mark: 'bad', text: /*i18n*/ "Black's pawn levers against the pair" },
    ],
    wants: {
      white: [/*i18n*/ 'Keep the pawns side by side', /*i18n*/ 'Push d5 when it opens lines', /*i18n*/ 'Use the space for an attack'],
      black: [
        /*i18n*/ 'Hit the pair with ...b5 or ...e5',
        /*i18n*/ 'Make one pawn move, then blockade it',
        /*i18n*/ 'Pressure c4 and d4 with pieces',
      ],
    },
    steps: [
      {
        kind: 'choose',
        text: /*i18n*/ 'Why are these pawns called hanging?',
        fen: HANGING,
        options: [
          {
            text: /*i18n*/ 'No pawns beside them can defend them',
            correct: true,
            why: /*i18n*/ 'Only pieces can protect them, so they are easy to attack.',
          },
          { text: /*i18n*/ 'They are pinned', why: /*i18n*/ 'Nothing pins them. The name is about having no pawn neighbors.' },
          { text: /*i18n*/ 'They are already lost', why: /*i18n*/ 'Not at all: side by side they control many squares.' },
        ],
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'You are Black. Which pawn push attacks the pair?',
        fen: 'r2q1rk1/p3bppp/bp2pn2/8/2PP4/P1N2N2/4BPPP/R2Q1RK1 b - - 0 14',
        options: [
          { text: '...b5', correct: true, why: /*i18n*/ 'The b-pawn hits c4, which is also pressed by the bishop on a6.' },
          { text: '...h6', why: /*i18n*/ 'A useful little move, but it does nothing to the pawns.' },
          { text: '...g6', why: /*i18n*/ 'It weakens your own king and leaves the pawns alone.' },
        ],
      },
      {
        kind: 'move',
        text: /*i18n*/ 'You are Black. Hit the pair.',
        fen: 'r2q1rk1/p3bppp/bp2pn2/8/2PP4/P1N2N2/4BPPP/R2Q1RK1 b - - 0 14',
        line: ['b6b5'],
        hint: /*i18n*/ 'Push the b-pawn one square to [[b5]].',
        done: /*i18n*/ 'Now c4 is hit twice. If it takes or pushes, the pair breaks up.',
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'If White answers by pushing c4-c5, what is left behind?',
        fen: HANGING,
        options: [
          {
            text: /*i18n*/ 'A weak pawn on d4 and a hole on d5',
            correct: true,
            why: /*i18n*/ 'The d-pawn loses its partner, and d5 becomes a free square for Black.',
          },
          {
            text: /*i18n*/ 'Nothing, pushing is always good',
            why: /*i18n*/ 'Every pawn move leaves squares behind that no pawn can guard again.',
          },
          { text: /*i18n*/ 'A passed pawn for Black', why: /*i18n*/ 'No black pawn becomes passed here.' },
        ],
      },
      {
        kind: 'move',
        text: /*i18n*/ 'You are White. Open the center while your pieces are ready.',
        fen: HANGING,
        line: ['d4d5'],
        hint: /*i18n*/ 'Push the d-pawn to [[d5]].',
        done: /*i18n*/ "After the trades on d5, White's pieces get open lines in the center.",
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'Queens and rooks have been traded. Are the hanging pawns stronger or weaker now?',
        options: [
          {
            text: /*i18n*/ 'Weaker',
            correct: true,
            why: /*i18n*/ 'With few pieces there is no attack for them to support, and they need constant defense.',
          },
          {
            text: /*i18n*/ 'Stronger',
            why: /*i18n*/ 'Their strength is the space and lines they give an attack. In an endgame they are just targets.',
          },
        ],
      },
    ],
    play: { fen: HANGING },
  },
  {
    level: 3,
    title: /*i18n*/ 'The Carlsbad structure',
    intro:
      /*i18n*/ 'Each side has a pawn on d4 or d5 after a trade on d5. White has one pawn fewer on the queen side and uses it to attack.',
    fen: CARLSBAD,
    marks: { circles: ['c6'], good: ['b4', 'b5'], bad: ['e4'] },
    legend: [
      { mark: 'circle', text: /*i18n*/ "White's target: the pawn on c6" },
      { mark: 'good', text: /*i18n*/ 'The minority attack: b4, then b5' },
      { mark: 'bad', text: /*i18n*/ "Black's knight outpost" },
    ],
    wants: {
      white: [
        /*i18n*/ 'Push b4 and b5 to hit c6',
        /*i18n*/ 'Leave Black with a weak pawn on c6 or d5',
        /*i18n*/ 'Use the half-open c-file',
      ],
      black: [/*i18n*/ 'Put a knight on e4', /*i18n*/ 'Attack on the king side', /*i18n*/ 'Meet b5 at a good moment'],
    },
    steps: [
      {
        kind: 'choose',
        text: /*i18n*/ "White has two queen-side pawns against Black's three. Why push them?",
        fen: CARLSBAD,
        options: [
          {
            text: /*i18n*/ 'To trade them and leave Black a weak pawn',
            correct: true,
            why: /*i18n*/ 'After b5 and a trade on c6, Black is left with a weak pawn on c6 or d5.',
          },
          { text: /*i18n*/ 'To make a passed pawn', why: /*i18n*/ 'Two pawns cannot pass three. The point is to create a weakness.' },
          { text: /*i18n*/ 'To castle long', why: /*i18n*/ 'White already castled short.' },
        ],
      },
      {
        kind: 'move',
        text: /*i18n*/ 'Start the minority attack.',
        fen: CARLSBAD,
        line: ['b2b4'],
        hint: /*i18n*/ 'Push the b-pawn two squares to [[b4]].',
        done: /*i18n*/ 'Next comes b5 to hit the pawn on c6.',
      },
      {
        kind: 'move',
        text: /*i18n*/ 'Black played ...a6 to stop b5. Prepare it again.',
        fen: 'r1bq1rk1/1p1nbppp/p1p2n2/3p4/1P1P4/2NBPN2/P1Q2PPP/R1B2RK1 w - - 0 11',
        line: ['a2a4'],
        hint: /*i18n*/ 'Support the b5 push with [[a4]].',
        done: /*i18n*/ 'With a4 in, b5 comes anyway.',
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'You are Black. Where does your knight want to go?',
        fen: 'r1bq1rk1/pp1nbppp/2p2n2/3p4/3P4/2NBPN2/PPQ2PPP/R1B2RK1 b - - 0 10',
        options: [
          { text: 'e4', correct: true, why: /*i18n*/ 'From e4 the knight hits c3 and f2, and kicking it with f3 weakens e3.' },
          { text: 'b6', why: /*i18n*/ 'From b6 the knight looks at nothing useful.' },
          { text: 'h5', why: /*i18n*/ 'A knight on the edge does little here.' },
        ],
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'After b5 and a trade on c6, what is Black often left with?',
        options: [
          {
            text: /*i18n*/ 'A weak pawn on c6',
            correct: true,
            why: /*i18n*/ 'It stands on a half-open file where White rooks can pile up on it.',
          },
          { text: /*i18n*/ 'An extra passed pawn', why: /*i18n*/ 'No: the trades leave weak pawns, not passed ones.' },
          { text: /*i18n*/ 'Nothing changes', why: /*i18n*/ 'The whole point of the attack is to change the pawns for the worse.' },
        ],
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'Which file do White rooks use in this plan?',
        fen: CARLSBAD,
        options: [
          { text: /*i18n*/ 'The c-file', correct: true, why: /*i18n*/ 'It is half-open for White and points at c6.' },
          { text: /*i18n*/ 'The e-file', why: /*i18n*/ 'The pawn on e3 still blocks it.' },
          { text: /*i18n*/ 'The h-file', why: /*i18n*/ 'Nothing happens on the h-file in this plan.' },
        ],
      },
    ],
    play: { fen: CARLSBAD },
  },
  {
    level: 4,
    title: /*i18n*/ 'The French pawn chain',
    intro: /*i18n*/ "White's pawns on d4 and e5 point at Black's king side. Black hits the chain from the side with ...c5 and ...f6.",
    fen: FRENCH,
    marks: { circles: ['d4', 'e5'], bad: ['c5', 'f6'], good: ['f4'] },
    legend: [
      { mark: 'circle', text: /*i18n*/ "White's pawn chain" },
      { mark: 'bad', text: /*i18n*/ "Black's levers against the chain" },
      { mark: 'good', text: /*i18n*/ 'Where White wants a pawn to support e5' },
    ],
    wants: {
      white: [
        /*i18n*/ 'Keep the chain solid with c3 and Nf3',
        /*i18n*/ 'Use the space on the king side',
        /*i18n*/ 'Attack where the chain points',
      ],
      black: [
        /*i18n*/ 'Hit the base d4 with ...c5, ...Nc6 and ...Qb6',
        /*i18n*/ 'Break with ...f6 later',
        /*i18n*/ 'Free the light-squared bishop',
      ],
    },
    steps: [
      {
        kind: 'choose',
        text: /*i18n*/ "Which way does White's chain point?",
        fen: FRENCH,
        options: [
          {
            text: /*i18n*/ "Toward Black's king side",
            correct: true,
            why: /*i18n*/ 'A chain points where its owner should attack: here at the squares around Black’s king.',
          },
          { text: /*i18n*/ "Toward Black's queen side", why: /*i18n*/ 'The chain goes from d4 up to e5, toward the king side.' },
        ],
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'Where should Black hit the chain?',
        fen: FRENCH,
        options: [
          { text: /*i18n*/ 'At the base, d4', correct: true, why: /*i18n*/ 'Take away the base and the whole chain wobbles.' },
          { text: /*i18n*/ 'At the head, e5', why: /*i18n*/ 'Possible later with ...f6, but the base is the main target.' },
          { text: /*i18n*/ 'Nowhere, just wait', why: /*i18n*/ 'If Black waits, White gets a free attack on the king side.' },
        ],
      },
      {
        kind: 'move',
        text: /*i18n*/ 'You are Black. Pile up on the base with your queen.',
        fen: 'r1bqkbnr/pp3ppp/2n1p3/2ppP3/3P4/2P2N2/PP3PPP/RNBQKB1R b KQkq - 2 5',
        line: ['d8b6'],
        hint: /*i18n*/ 'Bring the queen to [[b6]], where it hits d4 and b2.',
        done: /*i18n*/ 'Pawn, knight and queen all hit d4 now.',
      },
      {
        kind: 'choose',
        text: /*i18n*/ "Which side's light-squared bishop is the bad one here?",
        fen: FRENCH,
        options: [
          {
            text: /*i18n*/ "Black's, on c8",
            correct: true,
            why: /*i18n*/ 'It is shut in by its own pawns on e6 and d5, which stand on light squares.',
          },
          {
            text: /*i18n*/ "White's, on e2",
            why: /*i18n*/ "White's pawns on d4 and e5 stand on dark squares, so this bishop has open roads.",
          },
        ],
      },
      {
        kind: 'move',
        text: /*i18n*/ 'You are Black. Strike at the head of the chain too.',
        fen: FRENCH,
        line: ['f7f6'],
        hint: /*i18n*/ 'Push the f-pawn to [[f6]].',
        done: /*i18n*/ 'Now e5 is hit as well, and Black opens the f-file for a rook.',
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'Black takes on d4 and White takes back with the c-pawn. What did that change?',
        options: [
          {
            text: /*i18n*/ 'The d4-pawn can only be defended by pieces now',
            correct: true,
            why: /*i18n*/ 'With the c-pawn gone from c3, no pawn protects d4.',
          },
          { text: /*i18n*/ 'Nothing at all', why: /*i18n*/ 'The base lost its pawn support, which is exactly what Black wanted.' },
          { text: /*i18n*/ 'White won a pawn', why: /*i18n*/ 'It was a pawn trade: c5 for c3.' },
        ],
      },
    ],
    play: { fen: FRENCH },
  },
  {
    level: 5,
    title: /*i18n*/ 'Doubled c-pawns',
    intro: /*i18n*/ 'White took back on c3 with a pawn and got doubled pawns. In return White has the two bishops and a strong center.',
    fen: NIMZO,
    marks: { circles: ['c3', 'c4'], bad: ['a6', 'a5'], good: ['e4', 'f4'] },
    legend: [
      { mark: 'circle', text: /*i18n*/ "White's doubled c-pawns" },
      { mark: 'bad', text: /*i18n*/ 'Squares Black uses to attack c4' },
      { mark: 'good', text: /*i18n*/ "White's pawn storm in the center" },
    ],
    wants: {
      white: [/*i18n*/ 'Use the two bishops', /*i18n*/ 'Push e4 and f4 for an attack', /*i18n*/ 'Open the position'],
      black: [
        /*i18n*/ 'Keep the position closed',
        /*i18n*/ 'Attack c4 with ...Ba6, ...Na5 and ...Rc8',
        /*i18n*/ 'Trade into an endgame where c4 falls',
      ],
    },
    steps: [
      {
        kind: 'choose',
        text: /*i18n*/ 'What did White get for the doubled pawns?',
        fen: NIMZO,
        options: [
          {
            text: /*i18n*/ 'The two bishops and a strong center',
            correct: true,
            why: /*i18n*/ 'Black gave a bishop for the knight on c3, and the c3-pawn now helps the center.',
          },
          { text: /*i18n*/ 'Nothing', why: /*i18n*/ 'Doubled pawns are a price; White got bishops and center for it.' },
          { text: /*i18n*/ 'An extra pawn', why: /*i18n*/ 'Material is equal: it was a bishop for a knight.' },
        ],
      },
      {
        kind: 'move',
        text: /*i18n*/ 'You are Black. Hit c4 with your bishop.',
        fen: 'r1bq1rk1/p2p1ppp/1pn1pn2/2p5/2PPP3/P1PB4/4NPPP/R1BQK2R b KQ - 0 9',
        line: ['c8a6'],
        hint: /*i18n*/ 'The bishop on c8 goes to [[a6]].',
        done: /*i18n*/ 'The bishop stares at c4, which only the bishop on d3 defends.',
      },
      {
        kind: 'move',
        text: /*i18n*/ 'You are Black. Bring the knight in against c4.',
        fen: 'r2q1rk1/p2p1ppp/bpn1pn2/2p5/2PPPP2/P1PB4/4N1PP/R1BQK2R b KQ - 0 10',
        line: ['c6a5'],
        hint: /*i18n*/ 'The knight on c6 goes to [[a5]].',
        done: /*i18n*/ 'Bishop and knight both hit c4 now.',
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'Should Black open the position or keep it closed?',
        fen: NIMZO,
        options: [
          {
            text: /*i18n*/ 'Keep it closed',
            correct: true,
            why: /*i18n*/ 'Bishops love open lines. In a closed position Black’s knights are just as good.',
          },
          { text: /*i18n*/ 'Open it', why: /*i18n*/ 'Open lines help White’s two bishops most.' },
        ],
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'Which white pawn is the weakest?',
        fen: NIMZO,
        options: [
          { text: 'c4', correct: true, why: /*i18n*/ 'It stands in front of its twin, and no pawn can defend it.' },
          { text: 'd4', why: /*i18n*/ 'The pawns on c3 and e3 defend it.' },
          { text: 'e3', why: /*i18n*/ 'The pawn on f2 can defend it, and it is hard for Black to attack.' },
        ],
      },
      {
        kind: 'choose',
        text: /*i18n*/ 'Black has bishop, knight and rook all on c4. What is White’s best plan?',
        options: [
          {
            text: /*i18n*/ 'Attack the king fast, before c4 falls',
            correct: true,
            why: /*i18n*/ 'White plays for the attack the bishops and center promise, and the c4-pawn may be worth giving.',
          },
          {
            text: /*i18n*/ 'Defend c4 with everything',
            why: /*i18n*/ 'Then White’s pieces are passive and the bishops never get to work.',
          },
          { text: /*i18n*/ 'Trade queens', why: /*i18n*/ 'An endgame is exactly where doubled pawns hurt most.' },
        ],
      },
    ],
    play: { fen: NIMZO },
  },
];
