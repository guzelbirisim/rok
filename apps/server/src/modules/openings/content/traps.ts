import { START_FEN } from '@rok/rules';
import type { Lesson } from '@rok/shared';
import { Chess } from 'chess.js';

/**
 * Ten classic opening traps for the "Opening traps" skill, in the lesson format, written by us. The move
 * orders are well-known facts; every explanation is our own. Each position is the FEN after the given SAN
 * moves from the start, so traps.test.ts can replay every line. Two traps per level, easiest first.
 */
function after(moves: string): string {
  const chess = new Chess(START_FEN);
  for (const san of moves.split(' ')) chess.move(san);
  return chess.fen();
}

const trap = (id: string, title: string, summary: string, steps: Lesson['steps']): Lesson => ({
  id: `traps/${id}`,
  unit: 'openings',
  title,
  summary,
  minutes: 3,
  steps,
});

export const TRAPS: readonly Lesson[] = [
  trap('scholars-mate', /*i18n*/ "Scholar's mate", /*i18n*/ 'Queen and bishop gang up on f7.', [
    {
      kind: 'explain',
      fen: after('e4 e5 Bc4 Nc6'),
      text: /*i18n*/ 'Your bishop already aims at *f7*, the one square only Black\u2019s king defends. [[Qh5]] adds the queen. If Black looks away, [[Qxf7]] is checkmate.',
      marks: {
        arrows: [
          { from: 'd1', to: 'h5', tint: 'lime' },
          { from: 'c4', to: 'f7', tint: 'pink' },
        ],
        bad: ['f7'],
      },
    },
    {
      kind: 'move',
      fen: after('e4 e5 Bc4 Nc6 Qh5 Nf6'),
      line: ['h5f7'],
      accept: 'any-mate',
      text: /*i18n*/ 'Black attacked your queen with the knight but forgot about f7. Finish the game.',
      hint: /*i18n*/ 'Take on f7 with the queen. The bishop protects her.',
      wrong: {
        h5e5: /*i18n*/ 'Check, but the knight on c6 takes your queen.',
        c4f7: /*i18n*/ 'Check, but the king steps to e7 and lives. Take with the queen for mate.',
      },
      done: /*i18n*/ '[[Qxf7#]]. The bishop guards the queen, so the king cannot take her.',
    },
    {
      kind: 'choose',
      fen: after('e4 e5 Bc4 Nc6 Qh5'),
      text: /*i18n*/ 'You are Black here. Which move stops the mate?',
      options: [
        { text: 'g6', correct: true, why: /*i18n*/ 'Right. The pawn blocks the queen\u2019s path to f7 and attacks her too.' },
        { text: 'Nf6', why: /*i18n*/ 'It attacks the queen, but [[Qxf7]] is mate first.' },
        { text: 'a6', why: /*i18n*/ 'A waiting move. [[Qxf7]] is still mate.' },
      ],
    },
  ]),
  trap('caro-kann-smother', /*i18n*/ 'The Caro-Kann smother', /*i18n*/ 'A knight mates a king boxed in by its own pieces.', [
    {
      kind: 'explain',
      fen: after('e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7'),
      text: /*i18n*/ 'Black\u2019s pieces crowd around the king. Put your queen on [[e2]] and it *pins* the e7 pawn: that pawn can\u2019t move without exposing the king.',
      marks: { arrows: [{ from: 'd1', to: 'e2', tint: 'lime' }], circles: ['d6'] },
    },
    {
      kind: 'move',
      fen: after('e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7 Qe2 Ngf6'),
      line: ['e4d6'],
      accept: 'any-mate',
      text: /*i18n*/ 'Black just developed the knight to f6. Find the checkmate.',
      hint: /*i18n*/ 'A knight check that nobody can answer. Look at d6.',
      wrong: { e4f6: /*i18n*/ 'A good trade, but there is a checkmate on the board.' },
      done: /*i18n*/ '[[Nd6#]]. Smothered: the king\u2019s own pieces fill every escape square.',
    },
    {
      kind: 'choose',
      fen: after('e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7 Qe2 Ngf6 Nd6'),
      text: /*i18n*/ 'Why can\u2019t the e7 pawn take the knight on d6?',
      options: [
        {
          text: /*i18n*/ 'The queen on e2 pins it to the king',
          correct: true,
          why: /*i18n*/ 'Right. Taking would open the e-file onto the king, and that is never allowed.',
        },
        {
          text: /*i18n*/ 'Pawns cannot capture knights',
          why: /*i18n*/ 'Pawns can capture any piece diagonally forward. This one is pinned.',
        },
        { text: /*i18n*/ 'The knight is protected', why: /*i18n*/ 'Protection doesn\u2019t stop a capture. The pin does.' },
      ],
    },
  ]),
  trap('legals-mate', /*i18n*/ "Legal's mate", /*i18n*/ 'Give up the queen, mate with the minor pieces.', [
    {
      kind: 'explain',
      fen: after('e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6'),
      text: /*i18n*/ 'Black\u2019s bishop pins your knight to the queen. Black thinks the knight cannot move. But a pin to the queen is not a real pin: you *may* move it.',
      marks: { arrows: [{ from: 'g4', to: 'd1', tint: 'pink' }], circles: ['f7'] },
    },
    {
      kind: 'move',
      fen: after('e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6'),
      line: ['f3e5', 'g4d1', 'c4f7', 'e8e7', 'c3d5'],
      text: /*i18n*/ 'Spring Legal\u2019s trap. Move the pinned knight and offer your queen.',
      hint: /*i18n*/ 'The knight takes the pawn on e5. Then the bishop checks on f7.',
      wrong: {
        h2h3: /*i18n*/ 'Solid, but the trap needs the knight to jump now.',
        e5f7: /*i18n*/ 'Check with the bishop first. Without a check, Black keeps your queen.',
      },
      done: /*i18n*/ '[[Nd5#]]. Two knights and a bishop beat the queen.',
    },
    {
      kind: 'choose',
      fen: after('e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5'),
      text: /*i18n*/ 'You are Black after [[Nxe5]]. What is your best choice?',
      options: [
        {
          text: /*i18n*/ 'Take back with dxe5 and lose only a pawn',
          correct: true,
          why: /*i18n*/ 'Right. After [[Qxg4]] White is a pawn up, but you are still in the game.',
        },
        { text: /*i18n*/ 'Take the queen with Bxd1', why: /*i18n*/ '[[Bxf7+]] [[Ke7]] [[Nd5#]] is mate.' },
        { text: /*i18n*/ 'Ignore it and play Nf6', why: /*i18n*/ 'The knight on e5 and the bishop on c4 both hit f7. White wins more.' },
      ],
    },
  ]),
  trap('blackburne-shilling', /*i18n*/ 'The Blackburne Shilling trap', /*i18n*/ 'Bait the knight, then a queen raid.', [
    {
      kind: 'explain',
      fen: after('e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5'),
      text: /*i18n*/ 'Your knight jumped to d4 and left e5. White grabbed the pawn. Now one queen move attacks *two* things.',
      marks: {
        circles: ['g5'],
        arrows: [
          { from: 'g5', to: 'e5', tint: 'pink' },
          { from: 'g5', to: 'g2', tint: 'pink' },
        ],
      },
    },
    {
      kind: 'move',
      fen: after('e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5'),
      line: ['d8g5', 'e5f7', 'g5g2', 'h1f1', 'g2e4', 'c4e2', 'd4f3'],
      text: /*i18n*/ 'You are Black. Punish the greedy knight. Your queen leads the way.',
      hint: /*i18n*/ 'Qg5 hits the knight and g2 at once. Then take on g2 and e4.',
      wrong: { d8e7: /*i18n*/ 'It attacks the knight, but misses the g2 pawn.' },
      done: /*i18n*/ '[[Nf3#]]. A smothered mate after the queen raid.',
    },
    {
      kind: 'choose',
      fen: after('e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5'),
      text: /*i18n*/ 'Why is [[Qg5]] so strong here?',
      options: [
        {
          text: /*i18n*/ 'It attacks the knight and the g2 pawn at once',
          correct: true,
          why: /*i18n*/ 'Right. A double attack, and g2 guards the rook on h1.',
        },
        { text: /*i18n*/ 'It threatens mate on g2 right away', why: /*i18n*/ 'Not yet. It wins material first, and the mate comes later.' },
        { text: /*i18n*/ 'It protects the knight on d4', why: /*i18n*/ 'The knight is safe anyway. The point is the double attack.' },
      ],
    },
  ]),
  trap('fishing-pole', /*i18n*/ 'The Fishing Pole', /*i18n*/ 'A knight as bait opens the h-file.', [
    {
      kind: 'explain',
      fen: after('e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Ng4 h3'),
      text: /*i18n*/ 'Your knight on g4 is the *bait*. If White takes it, the h-pawn takes back and your rook on h8 sees all the way to h1.',
      marks: { arrows: [{ from: 'h8', to: 'h2', tint: 'orange' }], circles: ['g4'] },
    },
    {
      kind: 'move',
      fen: after('e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Ng4 h3'),
      line: ['h7h5', 'h3g4', 'h5g4', 'f3e5', 'd8h4'],
      text: /*i18n*/ 'You are Black. Leave the knight hanging and set the hook.',
      hint: /*i18n*/ 'Push the h-pawn two squares. Later the queen joins on h4.',
      wrong: { g4f6: /*i18n*/ 'Safe, but the fishing pole needs the bait to stay.' },
      done: /*i18n*/ '[[Qh4]]. The queen and rook both aim at h2: mate is coming and White can\u2019t stop it.',
    },
    {
      kind: 'choose',
      fen: after('e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Ng4 h3 h5'),
      text: /*i18n*/ 'You are White. What is the safe answer to the bait?',
      options: [
        {
          text: /*i18n*/ 'Leave it and develop, for example d3 or Nc3',
          correct: true,
          why: /*i18n*/ 'Right. Taking opens the h-file toward your own king.',
        },
        {
          text: /*i18n*/ 'hxg4: a free knight is a free knight',
          why: /*i18n*/ 'After [[hxg4]] the rook and queen use the open h-file to mate.',
        },
        { text: /*i18n*/ 'Move the king to h1', why: /*i18n*/ 'Walking onto the file that is about to open makes it worse.' },
      ],
    },
  ]),
  trap('englund', /*i18n*/ 'The Englund Gambit trap', /*i18n*/ 'The queen lands on c1 with mate.', [
    {
      kind: 'explain',
      fen: after('d4 e5 dxe5 Nc6 Nf3 Qe7 Bf4 Qb4+ Bd2 Qxb2 Bc3'),
      text: /*i18n*/ 'Your queen grabbed b2 and attacks the rook. White\u2019s bishop came to c3 to chase her. Look at *c1*: who guards it now?',
      marks: { circles: ['c1'], arrows: [{ from: 'b2', to: 'c1', tint: 'pink' }] },
    },
    {
      kind: 'move',
      fen: after('d4 e5 dxe5 Nc6 Nf3 Qe7 Bf4 Qb4+ Bd2 Qxb2 Bc3'),
      line: ['f8b4', 'd1d2', 'b4c3', 'd2c3', 'b2c1'],
      text: /*i18n*/ 'You are Black. Pin the bishop, then aim for c1.',
      hint: /*i18n*/ 'Your bishop goes to b4, pinning the bishop on c3 to the king.',
      wrong: {
        b2a1: /*i18n*/ 'The bishop on c3 guards a1, so you would lose the queen.',
        b2c3: /*i18n*/ 'The knight on b1 takes your queen. Let the bishop do the taking.',
      },
      done: /*i18n*/ '[[Qc1#]]. The knight on b1 blocks the rook, so nothing guards c1.',
    },
    {
      kind: 'choose',
      fen: after('d4 e5 dxe5 Nc6 Nf3 Qe7 Bf4 Qb4+ Bd2 Qxb2 Bc3 Bb4 Qd2 Bxc3 Qxc3 Qc1'),
      text: /*i18n*/ 'Why can\u2019t the rook on a1 take the queen?',
      options: [
        { text: /*i18n*/ 'Its own knight on b1 is in the way', correct: true, why: /*i18n*/ 'Right. Undeveloped pieces block each other.' },
        { text: /*i18n*/ 'The rook is pinned', why: /*i18n*/ 'Nothing pins it. The knight simply stands between.' },
        { text: /*i18n*/ 'Rooks cannot capture queens', why: /*i18n*/ 'Rooks can capture anything they reach. This one can\u2019t reach.' },
      ],
    },
  ]),
  trap('elephant', /*i18n*/ 'The Elephant trap', /*i18n*/ 'Give the queen, win it back with a pin.', [
    {
      kind: 'explain',
      fen: after('d4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5 Nxd5'),
      text: /*i18n*/ 'White thinks your knight on f6 is pinned to the queen and grabbed d5. But your queen\u2019s loss can be paid back with a *check*.',
      marks: { circles: ['d5'], arrows: [{ from: 'g5', to: 'd8', tint: 'pink' }] },
    },
    {
      kind: 'move',
      fen: after('d4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5 Nxd5'),
      line: ['f6d5', 'g5d8', 'f8b4', 'd1d2', 'b4d2', 'e1d2', 'e8d8'],
      text: /*i18n*/ 'You are Black. Take the knight, even though it costs your queen for a moment.',
      hint: /*i18n*/ 'Nxd5 first. After Bxd8, a bishop check wins the queen back.',
      wrong: { c7c6: /*i18n*/ 'Too slow. White keeps the pawn.' },
      done: /*i18n*/ 'You traded queens and you are a knight up. That is the Elephant trap.',
    },
    {
      kind: 'choose',
      fen: after('d4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5 Nxd5 Nxd5 Bxd8'),
      text: /*i18n*/ 'What makes [[Bb4+]] work?',
      options: [
        {
          text: /*i18n*/ 'White must answer the check, then the queen is lost',
          correct: true,
          why: /*i18n*/ 'Right. Qd2 blocks, and Bxd2+ takes the queen with check.',
        },
        { text: /*i18n*/ 'It attacks the rook on a1', why: /*i18n*/ 'It doesn\u2019t. The point is the check on the e1 king.' },
        { text: /*i18n*/ 'It frees the knight on d7', why: /*i18n*/ 'The knight is fine either way. The check wins the queen back.' },
      ],
    },
  ]),
  trap('siberian', /*i18n*/ 'The Siberian trap', /*i18n*/ 'One knight jump, two deadly threats.', [
    {
      kind: 'explain',
      fen: after('e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 e6 Bc4 Qc7 O-O Nf6 Qe2 Ng4 h3'),
      text: /*i18n*/ 'Your queen and knight both aim at *h2*. White pushed h3 to chase the knight. The knight on f3 is now the only guard of h2.',
      marks: { arrows: [{ from: 'c7', to: 'h2', tint: 'orange' }], circles: ['h2', 'f3'] },
    },
    {
      kind: 'move',
      fen: after('e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 e6 Bc4 Qc7 O-O Nf6 Qe2 Ng4 h3'),
      line: ['c6d4', 'f3d4', 'c7h2'],
      text: /*i18n*/ 'You are Black. Make a threat White can\u2019t meet.',
      hint: /*i18n*/ 'The other knight jumps to d4 and attacks the queen.',
      wrong: { g4e5: /*i18n*/ 'Safe, but you miss a trap.' },
      done: /*i18n*/ 'After [[Nd4]] the knight hits the queen. If White takes it, [[Qh2#]].',
    },
    {
      kind: 'choose',
      fen: after('e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 e6 Bc4 Qc7 O-O Nf6 Qe2 Ng4 h3 Nd4'),
      text: /*i18n*/ 'Why can\u2019t White take the knight on d4?',
      options: [
        { text: /*i18n*/ 'The f3 knight guards h2', correct: true, why: /*i18n*/ 'Right. Once it leaves, [[Qh2#]] is mate.' },
        { text: /*i18n*/ 'The knight is protected by a pawn', why: /*i18n*/ 'The e6 pawn doesn\u2019t guard d4. The trick is h2.' },
        { text: /*i18n*/ 'It is illegal', why: /*i18n*/ 'It is legal. It just loses to mate.' },
      ],
    },
  ]),
  trap('lasker', /*i18n*/ 'The Lasker trap', /*i18n*/ 'Promote to a knight, with check.', [
    {
      kind: 'explain',
      fen: after('d4 d5 c4 e5 dxe5 d4 e3 Bb4+ Bd2'),
      text: /*i18n*/ 'In the Albin Countergambit your d4 pawn is a thorn in White\u2019s side. White blocked the check with the bishop. Now the pawn starts to run.',
      marks: { arrows: [{ from: 'd4', to: 'e3', tint: 'lime' }] },
    },
    {
      kind: 'move',
      fen: after('d4 d5 c4 e5 dxe5 d4 e3 Bb4+ Bd2'),
      line: ['d4e3', 'd2b4', 'e3f2', 'e1e2', 'f2g1n'],
      text: /*i18n*/ 'You are Black. Push the pawn all the way and pick the right piece at the end.',
      hint: /*i18n*/ 'Take on e3, then on f2 with check. The last capture on g1 promotes.',
      wrong: {
        b4d2: /*i18n*/ 'A fair trade, but you miss the trap.',
        f2g1q: /*i18n*/ 'No check. From g1 only a knight gives check.',
        f2g1r: /*i18n*/ 'No check. From g1 only a knight gives check.',
        f2g1b: /*i18n*/ 'No check. From g1 only a knight gives check.',
      },
      done: /*i18n*/ 'A knight on g1 gives *check*. After [[Rxg1]], [[Bg4+]] wins White\u2019s queen.',
    },
    {
      kind: 'choose',
      fen: after('d4 d5 c4 e5 dxe5 d4 e3 Bb4+ Bd2 dxe3 Bxb4 exf2+ Ke2'),
      text: /*i18n*/ 'Why promote to a knight instead of a queen?',
      options: [
        {
          text: /*i18n*/ 'The knight gives check, so White has no time',
          correct: true,
          why: /*i18n*/ 'Right. A queen on g1 gives no check and the rook just takes her.',
        },
        { text: /*i18n*/ 'Knights are worth more than queens', why: /*i18n*/ 'Not at all. The knight wins because of the check.' },
        { text: /*i18n*/ 'You cannot have two queens', why: /*i18n*/ 'You can. Here the check matters more.' },
      ],
    },
  ]),
  trap('kieninger', /*i18n*/ 'The Kieninger trap', /*i18n*/ 'A smothered mate in the Budapest Gambit.', [
    {
      kind: 'explain',
      fen: after('d4 Nf6 c4 e5 dxe5 Ng4 Nf3 Nc6 Bf4 Bb4+ Nbd2 Qe7 a3'),
      text: /*i18n*/ 'Your queen on e7 lines up with White\u2019s king on e1, so the e2 pawn is *pinned*. White just asked your bishop to leave.',
      marks: { arrows: [{ from: 'e7', to: 'e1', tint: 'pink' }], circles: ['d3'] },
    },
    {
      kind: 'move',
      fen: after('d4 Nf6 c4 e5 dxe5 Ng4 Nf3 Nc6 Bf4 Bb4+ Nbd2 Qe7 a3'),
      line: ['g4e5', 'a3b4', 'e5d3'],
      text: /*i18n*/ 'You are Black. Ignore the attack on your bishop and win back the pawn with the knight from g4.',
      hint: /*i18n*/ 'Take on e5 with the knight from g4.',
      wrong: {
        b4d2: /*i18n*/ 'A plain trade. There is a trap here.',
        c6e5: /*i18n*/ 'Use the knight from g4. The c6 knight already guards the center.',
        e7e5: /*i18n*/ 'The bishop on f4 takes your queen.',
      },
      done: /*i18n*/ '[[Nd3#]]. The pinned e2 pawn can\u2019t take, and the king has no square.',
    },
    {
      kind: 'choose',
      fen: after('d4 Nf6 c4 e5 dxe5 Ng4 Nf3 Nc6 Bf4 Bb4+ Nbd2 Qe7 a3 Ngxe5'),
      text: /*i18n*/ 'You are White. What should you do instead of taking the bishop?',
      options: [
        {
          text: /*i18n*/ 'Push e3, so the bishop on f1 guards d3',
          correct: true,
          why: /*i18n*/ 'Right. Now Nd3 is no longer mate: the bishop just takes it.',
        },
        { text: /*i18n*/ 'Take the bishop at once, it\u2019s free', why: /*i18n*/ '[[axb4]] allows [[Nd3#]].' },
        { text: /*i18n*/ 'Push h3', why: /*i18n*/ 'It doesn\u2019t touch d3. [[Nd3#]] is still mate.' },
      ],
    },
  ]),
];

/** Traps per skill level: two each, easiest first. */
export const TRAPS_PER_LEVEL = 2;

export function trapsForLevel(level: number): Lesson[] {
  return TRAPS.slice((level - 1) * TRAPS_PER_LEVEL, level * TRAPS_PER_LEVEL);
}
