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
    title: "The isolated queen's pawn",
    intro: "White's d-pawn has no pawns beside it. That gives White space and active pieces, and gives Black a target.",
    fen: IQP,
    marks: { good: ['c5', 'e5'], bad: ['d5'], circles: ['d4'] },
    legend: [
      { mark: 'good', text: "Outposts for White's knights" },
      { mark: 'bad', text: "Black's blockade square" },
      { mark: 'circle', text: 'The isolated pawn' },
    ],
    wants: {
      white: ['A knight on e5, then attack the king', 'Keep pieces on the board', 'Push d5 at the right moment to open lines'],
      black: ['Put a piece on d5 to stop the pawn', 'Trade pieces: the pawn gets weaker in an endgame', 'Pile up on d4 with rooks'],
    },
    steps: [
      {
        kind: 'choose',
        text: 'Which square is the best home for a White knight?',
        fen: IQP,
        options: [
          { text: 'e5', correct: true, why: 'No black pawn can chase it from e5, and from there it eyes f7 and c6.' },
          { text: 'b5', why: 'From b5 the knight is far from the king and does very little.' },
          { text: 'h4', why: 'A knight on the edge controls only half as many squares.' },
        ],
      },
      {
        kind: 'move',
        text: 'Put your knight on its outpost.',
        fen: IQP,
        line: ['f3e5'],
        hint: 'The knight on f3 is one jump away from [[e5]].',
        done: 'The knight sits on e5, and no black pawn can kick it away.',
      },
      {
        kind: 'choose',
        text: 'You are Black. Where do you want a piece, to stop the pawn?',
        fen: IQP,
        options: [
          { text: 'd5', correct: true, why: 'A piece on d5 blocks the pawn, and no white pawn can chase it away.' },
          { text: 'd6', why: 'From d6 a piece blocks nothing: the pawn can still advance to d5.' },
          { text: 'c4', why: "c4 is far from the pawn and doesn't stop it moving." },
        ],
      },
      {
        kind: 'move',
        text: 'You are Black. Blockade the pawn with your knight.',
        fen: 'r1bq1rk1/pp2bppp/2n1pn2/8/3P4/2NB1N2/PP3PPP/R1BQR1K1 b - - 1 10',
        line: ['f6d5'],
        hint: 'The knight on f6 can jump straight to [[d5]].',
        done: 'The knight blocks the pawn and is safe from pawn attacks.',
      },
      {
        kind: 'choose',
        text: 'All the minor pieces and queens are gone. Who is happier?',
        fen: '3r2k1/pp3ppp/4p3/8/3P4/8/PP3PPP/3R2K1 w - - 0 25',
        options: [
          {
            text: 'Black',
            correct: true,
            why: 'With few pieces left, White has no attack, and the d4-pawn is just a weak pawn Black can win.',
          },
          { text: 'White', why: "White's space mattered while there were pieces to use it. Now the pawn only needs defending." },
          { text: 'Nobody, the pawn does not matter', why: 'It does: an isolated pawn is much weaker in an endgame.' },
        ],
      },
      {
        kind: 'choose',
        text: 'When is the push d4-d5 a good idea for White?',
        fen: IQP,
        options: [
          {
            text: 'When White’s pieces are ready to use the lines it opens',
            correct: true,
            why: 'The push trades the weak pawn and opens the center for pieces that are already aimed there.',
          },
          { text: 'As early as possible', why: 'Pushed too soon, the pawn is simply traded and White has nothing to show for it.' },
          { text: 'Never', why: "It's White's main way to free the position, so it's often exactly right." },
        ],
      },
    ],
    play: { fen: IQP },
  },
  {
    level: 2,
    title: 'Hanging pawns',
    intro: 'White has two pawns side by side on c4 and d4 with no pawns next to them. Together they are strong; split up, they are weak.',
    fen: HANGING,
    marks: { circles: ['c4', 'd4'], good: ['d5'], bad: ['b5', 'e5'] },
    legend: [
      { mark: 'circle', text: 'The hanging pawns' },
      { mark: 'good', text: "White's push to open lines" },
      { mark: 'bad', text: "Black's pawn levers against the pair" },
    ],
    wants: {
      white: ['Keep the pawns side by side', 'Push d5 when it opens lines', 'Use the space for an attack'],
      black: ['Hit the pair with ...b5 or ...e5', 'Make one pawn move, then blockade it', 'Pressure c4 and d4 with pieces'],
    },
    steps: [
      {
        kind: 'choose',
        text: 'Why are these pawns called hanging?',
        fen: HANGING,
        options: [
          { text: 'No pawns beside them can defend them', correct: true, why: 'Only pieces can protect them, so they are easy to attack.' },
          { text: 'They are pinned', why: 'Nothing pins them. The name is about having no pawn neighbors.' },
          { text: 'They are already lost', why: 'Not at all: side by side they control many squares.' },
        ],
      },
      {
        kind: 'choose',
        text: 'You are Black. Which pawn push attacks the pair?',
        fen: 'r2q1rk1/p3bppp/bp2pn2/8/2PP4/P1N2N2/4BPPP/R2Q1RK1 b - - 0 14',
        options: [
          { text: '...b5', correct: true, why: 'The b-pawn hits c4, which is also pressed by the bishop on a6.' },
          { text: '...h6', why: 'A useful little move, but it does nothing to the pawns.' },
          { text: '...g6', why: 'It weakens your own king and leaves the pawns alone.' },
        ],
      },
      {
        kind: 'move',
        text: 'You are Black. Hit the pair.',
        fen: 'r2q1rk1/p3bppp/bp2pn2/8/2PP4/P1N2N2/4BPPP/R2Q1RK1 b - - 0 14',
        line: ['b6b5'],
        hint: 'Push the b-pawn one square to [[b5]].',
        done: 'Now c4 is hit twice. If it takes or pushes, the pair breaks up.',
      },
      {
        kind: 'choose',
        text: 'If White answers by pushing c4-c5, what is left behind?',
        fen: HANGING,
        options: [
          {
            text: 'A weak pawn on d4 and a hole on d5',
            correct: true,
            why: 'The d-pawn loses its partner, and d5 becomes a free square for Black.',
          },
          { text: 'Nothing, pushing is always good', why: 'Every pawn move leaves squares behind that no pawn can guard again.' },
          { text: 'A passed pawn for Black', why: 'No black pawn becomes passed here.' },
        ],
      },
      {
        kind: 'move',
        text: 'You are White. Open the center while your pieces are ready.',
        fen: HANGING,
        line: ['d4d5'],
        hint: 'Push the d-pawn to [[d5]].',
        done: "After the trades on d5, White's pieces get open lines in the center.",
      },
      {
        kind: 'choose',
        text: 'Queens and rooks have been traded. Are the hanging pawns stronger or weaker now?',
        options: [
          { text: 'Weaker', correct: true, why: 'With few pieces there is no attack for them to support, and they need constant defense.' },
          { text: 'Stronger', why: 'Their strength is the space and lines they give an attack. In an endgame they are just targets.' },
        ],
      },
    ],
    play: { fen: HANGING },
  },
  {
    level: 3,
    title: 'The Carlsbad structure',
    intro: 'Each side has a pawn on d4 or d5 after a trade on d5. White has one pawn fewer on the queen side and uses it to attack.',
    fen: CARLSBAD,
    marks: { circles: ['c6'], good: ['b4', 'b5'], bad: ['e4'] },
    legend: [
      { mark: 'circle', text: "White's target: the pawn on c6" },
      { mark: 'good', text: 'The minority attack: b4, then b5' },
      { mark: 'bad', text: "Black's knight outpost" },
    ],
    wants: {
      white: ['Push b4 and b5 to hit c6', 'Leave Black with a weak pawn on c6 or d5', 'Use the half-open c-file'],
      black: ['Put a knight on e4', 'Attack on the king side', 'Meet b5 at a good moment'],
    },
    steps: [
      {
        kind: 'choose',
        text: "White has two queen-side pawns against Black's three. Why push them?",
        fen: CARLSBAD,
        options: [
          {
            text: 'To trade them and leave Black a weak pawn',
            correct: true,
            why: 'After b5 and a trade on c6, Black is left with a weak pawn on c6 or d5.',
          },
          { text: 'To make a passed pawn', why: 'Two pawns cannot pass three. The point is to create a weakness.' },
          { text: 'To castle long', why: 'White already castled short.' },
        ],
      },
      {
        kind: 'move',
        text: 'Start the minority attack.',
        fen: CARLSBAD,
        line: ['b2b4'],
        hint: 'Push the b-pawn two squares to [[b4]].',
        done: 'Next comes b5 to hit the pawn on c6.',
      },
      {
        kind: 'move',
        text: 'Black played ...a6 to stop b5. Prepare it again.',
        fen: 'r1bq1rk1/1p1nbppp/p1p2n2/3p4/1P1P4/2NBPN2/P1Q2PPP/R1B2RK1 w - - 0 11',
        line: ['a2a4'],
        hint: 'Support the b5 push with [[a4]].',
        done: 'With a4 in, b5 comes anyway.',
      },
      {
        kind: 'choose',
        text: 'You are Black. Where does your knight want to go?',
        fen: 'r1bq1rk1/pp1nbppp/2p2n2/3p4/3P4/2NBPN2/PPQ2PPP/R1B2RK1 b - - 0 10',
        options: [
          { text: 'e4', correct: true, why: 'From e4 the knight hits c3 and f2, and kicking it with f3 weakens e3.' },
          { text: 'b6', why: 'From b6 the knight looks at nothing useful.' },
          { text: 'h5', why: 'A knight on the edge does little here.' },
        ],
      },
      {
        kind: 'choose',
        text: 'After b5 and a trade on c6, what is Black often left with?',
        options: [
          { text: 'A weak pawn on c6', correct: true, why: 'It stands on a half-open file where White rooks can pile up on it.' },
          { text: 'An extra passed pawn', why: 'No: the trades leave weak pawns, not passed ones.' },
          { text: 'Nothing changes', why: 'The whole point of the attack is to change the pawns for the worse.' },
        ],
      },
      {
        kind: 'choose',
        text: 'Which file do White rooks use in this plan?',
        fen: CARLSBAD,
        options: [
          { text: 'The c-file', correct: true, why: 'It is half-open for White and points at c6.' },
          { text: 'The e-file', why: 'The pawn on e3 still blocks it.' },
          { text: 'The h-file', why: 'Nothing happens on the h-file in this plan.' },
        ],
      },
    ],
    play: { fen: CARLSBAD },
  },
  {
    level: 4,
    title: 'The French pawn chain',
    intro: "White's pawns on d4 and e5 point at Black's king side. Black hits the chain from the side with ...c5 and ...f6.",
    fen: FRENCH,
    marks: { circles: ['d4', 'e5'], bad: ['c5', 'f6'], good: ['f4'] },
    legend: [
      { mark: 'circle', text: "White's pawn chain" },
      { mark: 'bad', text: "Black's levers against the chain" },
      { mark: 'good', text: 'Where White wants a pawn to support e5' },
    ],
    wants: {
      white: ['Keep the chain solid with c3 and Nf3', 'Use the space on the king side', 'Attack where the chain points'],
      black: ['Hit the base d4 with ...c5, ...Nc6 and ...Qb6', 'Break with ...f6 later', 'Free the light-squared bishop'],
    },
    steps: [
      {
        kind: 'choose',
        text: "Which way does White's chain point?",
        fen: FRENCH,
        options: [
          {
            text: "Toward Black's king side",
            correct: true,
            why: 'A chain points where its owner should attack: here at the squares around Black’s king.',
          },
          { text: "Toward Black's queen side", why: 'The chain goes from d4 up to e5, toward the king side.' },
        ],
      },
      {
        kind: 'choose',
        text: 'Where should Black hit the chain?',
        fen: FRENCH,
        options: [
          { text: 'At the base, d4', correct: true, why: 'Take away the base and the whole chain wobbles.' },
          { text: 'At the head, e5', why: 'Possible later with ...f6, but the base is the main target.' },
          { text: 'Nowhere, just wait', why: 'If Black waits, White gets a free attack on the king side.' },
        ],
      },
      {
        kind: 'move',
        text: 'You are Black. Pile up on the base with your queen.',
        fen: 'r1bqkbnr/pp3ppp/2n1p3/2ppP3/3P4/2P2N2/PP3PPP/RNBQKB1R b KQkq - 2 5',
        line: ['d8b6'],
        hint: 'Bring the queen to [[b6]], where it hits d4 and b2.',
        done: 'Pawn, knight and queen all hit d4 now.',
      },
      {
        kind: 'choose',
        text: "Which side's light-squared bishop is the bad one here?",
        fen: FRENCH,
        options: [
          { text: "Black's, on c8", correct: true, why: 'It is shut in by its own pawns on e6 and d5, which stand on light squares.' },
          { text: "White's, on e2", why: "White's pawns on d4 and e5 stand on dark squares, so this bishop has open roads." },
        ],
      },
      {
        kind: 'move',
        text: 'You are Black. Strike at the head of the chain too.',
        fen: FRENCH,
        line: ['f7f6'],
        hint: 'Push the f-pawn to [[f6]].',
        done: 'Now e5 is hit as well, and Black opens the f-file for a rook.',
      },
      {
        kind: 'choose',
        text: 'Black takes on d4 and White takes back with the c-pawn. What did that change?',
        options: [
          {
            text: 'The d4-pawn can only be defended by pieces now',
            correct: true,
            why: 'With the c-pawn gone from c3, no pawn protects d4.',
          },
          { text: 'Nothing at all', why: 'The base lost its pawn support, which is exactly what Black wanted.' },
          { text: 'White won a pawn', why: 'It was a pawn trade: c5 for c3.' },
        ],
      },
    ],
    play: { fen: FRENCH },
  },
  {
    level: 5,
    title: 'Doubled c-pawns',
    intro: 'White took back on c3 with a pawn and got doubled pawns. In return White has the two bishops and a strong center.',
    fen: NIMZO,
    marks: { circles: ['c3', 'c4'], bad: ['a6', 'a5'], good: ['e4', 'f4'] },
    legend: [
      { mark: 'circle', text: "White's doubled c-pawns" },
      { mark: 'bad', text: 'Squares Black uses to attack c4' },
      { mark: 'good', text: "White's pawn storm in the center" },
    ],
    wants: {
      white: ['Use the two bishops', 'Push e4 and f4 for an attack', 'Open the position'],
      black: ['Keep the position closed', 'Attack c4 with ...Ba6, ...Na5 and ...Rc8', 'Trade into an endgame where c4 falls'],
    },
    steps: [
      {
        kind: 'choose',
        text: 'What did White get for the doubled pawns?',
        fen: NIMZO,
        options: [
          {
            text: 'The two bishops and a strong center',
            correct: true,
            why: 'Black gave a bishop for the knight on c3, and the c3-pawn now helps the center.',
          },
          { text: 'Nothing', why: 'Doubled pawns are a price; White got bishops and center for it.' },
          { text: 'An extra pawn', why: 'Material is equal: it was a bishop for a knight.' },
        ],
      },
      {
        kind: 'move',
        text: 'You are Black. Hit c4 with your bishop.',
        fen: 'r1bq1rk1/p2p1ppp/1pn1pn2/2p5/2PPP3/P1PB4/4NPPP/R1BQK2R b KQ - 0 9',
        line: ['c8a6'],
        hint: 'The bishop on c8 goes to [[a6]].',
        done: 'The bishop stares at c4, which only the bishop on d3 defends.',
      },
      {
        kind: 'move',
        text: 'You are Black. Bring the knight in against c4.',
        fen: 'r2q1rk1/p2p1ppp/bpn1pn2/2p5/2PPPP2/P1PB4/4N1PP/R1BQK2R b KQ - 0 10',
        line: ['c6a5'],
        hint: 'The knight on c6 goes to [[a5]].',
        done: 'Bishop and knight both hit c4 now.',
      },
      {
        kind: 'choose',
        text: 'Should Black open the position or keep it closed?',
        fen: NIMZO,
        options: [
          { text: 'Keep it closed', correct: true, why: 'Bishops love open lines. In a closed position Black’s knights are just as good.' },
          { text: 'Open it', why: 'Open lines help White’s two bishops most.' },
        ],
      },
      {
        kind: 'choose',
        text: 'Which white pawn is the weakest?',
        fen: NIMZO,
        options: [
          { text: 'c4', correct: true, why: 'It stands in front of its twin, and no pawn can defend it.' },
          { text: 'd4', why: 'The pawns on c3 and e3 defend it.' },
          { text: 'e3', why: 'The pawn on f2 can defend it, and it is hard for Black to attack.' },
        ],
      },
      {
        kind: 'choose',
        text: 'Black has bishop, knight and rook all on c4. What is White’s best plan?',
        options: [
          {
            text: 'Attack the king fast, before c4 falls',
            correct: true,
            why: 'White plays for the attack the bishops and center promise, and the c4-pawn may be worth giving.',
          },
          { text: 'Defend c4 with everything', why: 'Then White’s pieces are passive and the bishops never get to work.' },
          { text: 'Trade queens', why: 'An endgame is exactly where doubled pawns hurt most.' },
        ],
      },
    ],
    play: { fen: NIMZO },
  },
];
