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
  trap('scholars-mate', "Scholar's mate", 'Queen and bishop gang up on f7.', [
    {
      kind: 'explain',
      fen: after('e4 e5 Bc4 Nc6'),
      text: 'Your bishop already aims at *f7*, the one square only Black\u2019s king defends. [[Qh5]] adds the queen. If Black looks away, [[Qxf7]] is checkmate.',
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
      text: 'Black attacked your queen with the knight but forgot about f7. Finish the game.',
      hint: 'Take on f7 with the queen. The bishop protects her.',
      wrong: { h5e5: 'Check, but the knight on c6 takes your queen.' },
      done: '[[Qxf7#]]. The bishop guards the queen, so the king cannot take her.',
    },
    {
      kind: 'choose',
      fen: after('e4 e5 Bc4 Nc6 Qh5'),
      text: 'You are Black here. Which move stops the mate?',
      options: [
        { text: 'g6', correct: true, why: 'Right. The pawn blocks the queen\u2019s path to f7 and attacks her too.' },
        { text: 'Nf6', why: 'It attacks the queen, but [[Qxf7]] is mate first.' },
        { text: 'a6', why: 'A waiting move. [[Qxf7]] is still mate.' },
      ],
    },
  ]),
  trap('caro-kann-smother', 'The Caro-Kann smother', 'A knight mates a king boxed in by its own pieces.', [
    {
      kind: 'explain',
      fen: after('e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7'),
      text: 'Black\u2019s pieces crowd around the king. Put your queen on [[e2]] and it *pins* the e7 pawn: that pawn can\u2019t move without exposing the king.',
      marks: { arrows: [{ from: 'd1', to: 'e2', tint: 'lime' }], circles: ['d6'] },
    },
    {
      kind: 'move',
      fen: after('e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7 Qe2 Ngf6'),
      line: ['e4d6'],
      accept: 'any-mate',
      text: 'Black just developed the knight to f6. Find the checkmate.',
      hint: 'A knight check that nobody can answer. Look at d6.',
      wrong: { e4f6: 'A good trade, but there is a checkmate on the board.' },
      done: '[[Nd6#]]. Smothered: the king\u2019s own pieces fill every escape square.',
    },
    {
      kind: 'choose',
      fen: after('e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7 Qe2 Ngf6 Nd6'),
      text: 'Why can\u2019t the e7 pawn take the knight on d6?',
      options: [
        {
          text: 'The queen on e2 pins it to the king',
          correct: true,
          why: 'Right. Taking would open the e-file onto the king, and that is never allowed.',
        },
        { text: 'Pawns cannot capture knights', why: 'Pawns can capture any piece diagonally forward. This one is pinned.' },
        { text: 'The knight is protected', why: 'Protection doesn\u2019t stop a capture. The pin does.' },
      ],
    },
  ]),
  trap('legals-mate', "Legal's mate", 'Give up the queen, mate with the minor pieces.', [
    {
      kind: 'explain',
      fen: after('e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6'),
      text: 'Black\u2019s bishop pins your knight to the queen. Black thinks the knight cannot move. But a pin to the queen is not a real pin: you *may* move it.',
      marks: { arrows: [{ from: 'g4', to: 'd1', tint: 'pink' }], circles: ['f7'] },
    },
    {
      kind: 'move',
      fen: after('e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6'),
      line: ['f3e5', 'g4d1', 'c4f7', 'e8e7', 'c3d5'],
      text: 'Spring Legal\u2019s trap. Move the pinned knight and offer your queen.',
      hint: 'The knight takes the pawn on e5. Then the bishop checks on f7.',
      wrong: { h2h3: 'Solid, but the trap needs the knight to jump now.' },
      done: '[[Nd5#]]. Two knights and a bishop beat the queen.',
    },
    {
      kind: 'choose',
      fen: after('e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5'),
      text: 'You are Black after [[Nxe5]]. What is your best choice?',
      options: [
        {
          text: 'Take back with dxe5 and lose only a pawn',
          correct: true,
          why: 'Right. After [[Qxg4]] White is a pawn up, but you are still in the game.',
        },
        { text: 'Take the queen with Bxd1', why: '[[Bxf7+]] [[Ke7]] [[Nd5#]] is mate.' },
        { text: 'Ignore it and play Nf6', why: 'The knight on e5 and the bishop on c4 both hit f7. White wins more.' },
      ],
    },
  ]),
  trap('blackburne-shilling', 'The Blackburne Shilling trap', 'Bait the knight, then a queen raid.', [
    {
      kind: 'explain',
      fen: after('e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5'),
      text: 'Your knight jumped to d4 and left e5. White grabbed the pawn. Now one queen move attacks *two* things.',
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
      text: 'You are Black. Punish the greedy knight. Your queen leads the way.',
      hint: 'Qg5 hits the knight and g2 at once. Then take on g2 and e4.',
      wrong: { d8e7: 'It attacks the knight, but misses the g2 pawn.' },
      done: '[[Nf3#]]. A smothered mate after the queen raid.',
    },
    {
      kind: 'choose',
      fen: after('e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5'),
      text: 'Why is [[Qg5]] so strong here?',
      options: [
        {
          text: 'It attacks the knight and the g2 pawn at once',
          correct: true,
          why: 'Right. A double attack, and g2 guards the rook on h1.',
        },
        { text: 'It threatens mate on g2 right away', why: 'Not yet. It wins material first, and the mate comes later.' },
        { text: 'It protects the knight on d4', why: 'The knight is safe anyway. The point is the double attack.' },
      ],
    },
  ]),
  trap('fishing-pole', 'The Fishing Pole', 'A knight as bait opens the h-file.', [
    {
      kind: 'explain',
      fen: after('e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Ng4 h3'),
      text: 'Your knight on g4 is the *bait*. If White takes it, the h-pawn takes back and your rook on h8 sees all the way to h1.',
      marks: { arrows: [{ from: 'h8', to: 'h2', tint: 'orange' }], circles: ['g4'] },
    },
    {
      kind: 'move',
      fen: after('e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Ng4 h3'),
      line: ['h7h5', 'h3g4', 'h5g4', 'f3e5', 'd8h4'],
      text: 'You are Black. Leave the knight hanging and set the hook.',
      hint: 'Push the h-pawn two squares. Later the queen joins on h4.',
      wrong: { g4f6: 'Safe, but the fishing pole needs the bait to stay.' },
      done: '[[Qh4]]. The queen and rook both aim at h2: mate is coming and White can\u2019t stop it.',
    },
    {
      kind: 'choose',
      fen: after('e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Ng4 h3 h5'),
      text: 'You are White. What is the safe answer to the bait?',
      options: [
        { text: 'Leave it and develop, for example d3 or Nc3', correct: true, why: 'Right. Taking opens the h-file toward your own king.' },
        { text: 'hxg4: a free knight is a free knight', why: 'After [[hxg4]] the rook and queen use the open h-file to mate.' },
        { text: 'Move the king to h1', why: 'Walking onto the file that is about to open makes it worse.' },
      ],
    },
  ]),
  trap('englund', 'The Englund Gambit trap', 'The queen lands on c1 with mate.', [
    {
      kind: 'explain',
      fen: after('d4 e5 dxe5 Nc6 Nf3 Qe7 Bf4 Qb4+ Bd2 Qxb2 Bc3'),
      text: 'Your queen grabbed b2 and attacks the rook. White\u2019s bishop came to c3 to chase her. Look at *c1*: who guards it now?',
      marks: { circles: ['c1'], arrows: [{ from: 'b2', to: 'c1', tint: 'pink' }] },
    },
    {
      kind: 'move',
      fen: after('d4 e5 dxe5 Nc6 Nf3 Qe7 Bf4 Qb4+ Bd2 Qxb2 Bc3'),
      line: ['f8b4', 'd1d2', 'b4c3', 'd2c3', 'b2c1'],
      text: 'You are Black. Pin the bishop, then aim for c1.',
      hint: 'Your bishop goes to b4, pinning the bishop on c3 to the king.',
      wrong: { b2a1: 'The bishop on c3 guards a1, so you would lose the queen.' },
      done: '[[Qc1#]]. The knight on b1 blocks the rook, so nothing guards c1.',
    },
    {
      kind: 'choose',
      fen: after('d4 e5 dxe5 Nc6 Nf3 Qe7 Bf4 Qb4+ Bd2 Qxb2 Bc3 Bb4 Qd2 Bxc3 Qxc3 Qc1'),
      text: 'Why can\u2019t the rook on a1 take the queen?',
      options: [
        { text: 'Its own knight on b1 is in the way', correct: true, why: 'Right. Undeveloped pieces block each other.' },
        { text: 'The rook is pinned', why: 'Nothing pins it. The knight simply stands between.' },
        { text: 'Rooks cannot capture queens', why: 'Rooks can capture anything they reach. This one can\u2019t reach.' },
      ],
    },
  ]),
  trap('elephant', 'The Elephant trap', 'Give the queen, win it back with a pin.', [
    {
      kind: 'explain',
      fen: after('d4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5 Nxd5'),
      text: 'White thinks your knight on f6 is pinned to the queen and grabbed d5. But your queen\u2019s loss can be paid back with a *check*.',
      marks: { circles: ['d5'], arrows: [{ from: 'g5', to: 'd8', tint: 'pink' }] },
    },
    {
      kind: 'move',
      fen: after('d4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5 Nxd5'),
      line: ['f6d5', 'g5d8', 'f8b4', 'd1d2', 'b4d2', 'e1d2', 'e8d8'],
      text: 'You are Black. Take the knight, even though it costs your queen for a moment.',
      hint: 'Nxd5 first. After Bxd8, a bishop check wins the queen back.',
      wrong: { c7c6: 'Too slow. White keeps the pawn.' },
      done: 'You traded queens and you are a knight up. That is the Elephant trap.',
    },
    {
      kind: 'choose',
      fen: after('d4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5 Nxd5 Nxd5 Bxd8'),
      text: 'What makes [[Bb4+]] work?',
      options: [
        {
          text: 'White must answer the check, then the queen is lost',
          correct: true,
          why: 'Right. Qd2 blocks, and Bxd2+ takes the queen with check.',
        },
        { text: 'It attacks the rook on a1', why: 'It doesn\u2019t. The point is the check on the e1 king.' },
        { text: 'It frees the knight on d7', why: 'The knight is fine either way. The check wins the queen back.' },
      ],
    },
  ]),
  trap('siberian', 'The Siberian trap', 'One knight jump, two deadly threats.', [
    {
      kind: 'explain',
      fen: after('e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 e6 Bc4 Qc7 O-O Nf6 Qe2 Ng4 h3'),
      text: 'Your queen and knight both aim at *h2*. White pushed h3 to chase the knight. The knight on f3 is now the only guard of h2.',
      marks: { arrows: [{ from: 'c7', to: 'h2', tint: 'orange' }], circles: ['h2', 'f3'] },
    },
    {
      kind: 'move',
      fen: after('e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 e6 Bc4 Qc7 O-O Nf6 Qe2 Ng4 h3'),
      line: ['c6d4', 'f3d4', 'c7h2'],
      text: 'You are Black. Make a threat White can\u2019t meet.',
      hint: 'The other knight jumps to d4 and attacks the queen.',
      wrong: { g4e5: 'Safe, but you miss a trap.' },
      done: 'After [[Nd4]] the knight hits the queen. If White takes it, [[Qh2#]].',
    },
    {
      kind: 'choose',
      fen: after('e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 e6 Bc4 Qc7 O-O Nf6 Qe2 Ng4 h3 Nd4'),
      text: 'Why can\u2019t White take the knight on d4?',
      options: [
        { text: 'The f3 knight guards h2', correct: true, why: 'Right. Once it leaves, [[Qh2#]] is mate.' },
        { text: 'The knight is protected by a pawn', why: 'The e6 pawn doesn\u2019t guard d4. The trick is h2.' },
        { text: 'It is illegal', why: 'It is legal. It just loses to mate.' },
      ],
    },
  ]),
  trap('lasker', 'The Lasker trap', 'Promote to a knight, with check.', [
    {
      kind: 'explain',
      fen: after('d4 d5 c4 e5 dxe5 d4 e3 Bb4+ Bd2'),
      text: 'In the Albin Countergambit your d4 pawn is a thorn in White\u2019s side. White blocked the check with the bishop. Now the pawn starts to run.',
      marks: { arrows: [{ from: 'd4', to: 'e3', tint: 'lime' }] },
    },
    {
      kind: 'move',
      fen: after('d4 d5 c4 e5 dxe5 d4 e3 Bb4+ Bd2'),
      line: ['d4e3', 'd2b4', 'e3f2', 'e1e2', 'f2g1n'],
      text: 'You are Black. Push the pawn all the way and pick the right piece at the end.',
      hint: 'Take on e3, then on f2 with check. The last capture on g1 promotes.',
      wrong: { b4d2: 'A fair trade, but you miss the trap.' },
      done: 'A knight on g1 gives *check*. After [[Rxg1]], [[Bg4+]] wins White\u2019s queen.',
    },
    {
      kind: 'choose',
      fen: after('d4 d5 c4 e5 dxe5 d4 e3 Bb4+ Bd2 dxe3 Bxb4 exf2+ Ke2'),
      text: 'Why promote to a knight instead of a queen?',
      options: [
        {
          text: 'The knight gives check, so White has no time',
          correct: true,
          why: 'Right. A queen on g1 gives no check and the rook just takes her.',
        },
        { text: 'Knights are worth more than queens', why: 'Not at all. The knight wins because of the check.' },
        { text: 'You cannot have two queens', why: 'You can. Here the check matters more.' },
      ],
    },
  ]),
  trap('kieninger', 'The Kieninger trap', 'A smothered mate in the Budapest Gambit.', [
    {
      kind: 'explain',
      fen: after('d4 Nf6 c4 e5 dxe5 Ng4 Nf3 Nc6 Bf4 Bb4+ Nbd2 Qe7 a3'),
      text: 'Your queen on e7 lines up with White\u2019s king on e1, so the e2 pawn is *pinned*. White just asked your bishop to leave.',
      marks: { arrows: [{ from: 'e7', to: 'e1', tint: 'pink' }], circles: ['d3'] },
    },
    {
      kind: 'move',
      fen: after('d4 Nf6 c4 e5 dxe5 Ng4 Nf3 Nc6 Bf4 Bb4+ Nbd2 Qe7 a3'),
      line: ['g4e5', 'a3b4', 'e5d3'],
      text: 'You are Black. Ignore the attack on your bishop and win back the pawn with a threat.',
      hint: 'Take on e5 with the knight from g4.',
      wrong: { b4d2: 'A plain trade. There is a trap here.' },
      done: '[[Nd3#]]. The pinned e2 pawn can\u2019t take, and the king has no square.',
    },
    {
      kind: 'choose',
      fen: after('d4 Nf6 c4 e5 dxe5 Ng4 Nf3 Nc6 Bf4 Bb4+ Nbd2 Qe7 a3 Ngxe5'),
      text: 'You are White. What should you do instead of taking the bishop?',
      options: [
        {
          text: 'Push e3, so the bishop on f1 guards d3',
          correct: true,
          why: 'Right. Now Nd3 is no longer mate: the bishop just takes it.',
        },
        { text: 'Take the bishop at once, it\u2019s free', why: '[[axb4]] allows [[Nd3#]].' },
        { text: 'Push h3', why: 'It doesn\u2019t touch d3. [[Nd3#]] is still mate.' },
      ],
    },
  ]),
];

/** Traps per skill level: two each, easiest first. */
export const TRAPS_PER_LEVEL = 2;

export function trapsForLevel(level: number): Lesson[] {
  return TRAPS.slice((level - 1) * TRAPS_PER_LEVEL, level * TRAPS_PER_LEVEL);
}
