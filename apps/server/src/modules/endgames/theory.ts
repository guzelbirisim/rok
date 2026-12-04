import { ENDGAME_EXERCISES, type EndgameExerciseView, type EndgameSkillId } from '@rok/shared';
import { TRPCError } from '@trpc/server';

/**
 * Theory skills (spec, Endgames; canvas 15), written by us. The player always moves first and plays the
 * side to move: White exercises are wins, Black exercises are draws. Key squares and Opposition are king
 * and pawn positions checked against our own tables in theory.test.ts; the rook endings (Philidor and
 * Lucena) were checked against the Lichess tablebase when written.
 */

interface Exercise {
  fen: string;
  text: string;
  good?: string[];
  circles?: string[];
  /** Suggested first move as UCI. */
  arrow?: string;
  /** What this exercise adds, shown as "Next exercise" on the one before it. */
  teaser: string;
}

interface Level {
  rule: string;
  exercises: Exercise[];
}

/** The pawn's file and the files on either side, as letters (off-board ones filtered by the callers). */
const ks = (sq: string) => [-1, 0, 1].map((d) => String.fromCharCode(sq.charCodeAt(0) + d));
/** Key squares of a pawn on its 2nd to 4th rank: the three squares two ranks ahead. */
const near = (pawn: string) => {
  const r = Number(pawn[1]) + 2;
  return ks(pawn).flatMap((f) => (f >= 'a' && f <= 'h' ? [`${f}${r}`] : []));
};
/** Key squares of a pawn on its 5th or 6th rank: the three squares on each of the next two ranks. */
const far = (pawn: string) => {
  const r = Number(pawn[1]);
  return [r + 1, r + 2].flatMap((rank) => ks(pawn).flatMap((f) => (f >= 'a' && f <= 'h' && rank <= 8 ? [`${f}${rank}`] : [])));
};

export const THEORY: Record<EndgameSkillId, Level[]> = {
  'key-squares': [
    {
      rule: 'The rule: for a pawn on its 2nd to 4th rank, the key squares are the three squares two ranks in front of it.',
      exercises: [
        {
          fen: '4k3/8/4K3/8/4P3/8/8/8 w - - 0 1',
          text: 'With a pawn on e4, the *key squares* are [[d6]], [[e6]] and [[f6]]. Your king is already on e6, so this wins whatever Black does. Now prove it: push the pawn while your king guards the way.',
          good: near('e4'),
          arrow: 'e4e5',
          teaser: 'the same rule with a pawn on c3.',
        },
        {
          fen: '8/2k5/8/2K5/8/2P5/8/8 w - - 0 1',
          text: 'Pawn on c3: the key squares are [[b5]], [[c5]] and [[d5]], and your king stands on c5. Keep it in front of the pawn and bring the pawn up behind it.',
          good: near('c3'),
          teaser: 'a pawn that has not moved yet.',
        },
        {
          fen: '8/8/5k2/8/3K4/8/3P4/8 w - - 0 1',
          text: 'Even a pawn on its first square wins once your king reaches a key square. For d2 they are [[c4]], [[d4]] and [[e4]]. Lead with the king, the pawn follows.',
          good: near('d2'),
          teaser: 'a pawn on the g-file.',
        },
        {
          fen: '6k1/8/8/5K2/8/6P1/8/8 w - - 0 1',
          text: 'Pawn on g3, king on [[f5]]: a key square. Black is close, so keep your king ahead of the pawn and never let the black king stand in front of it.',
          good: near('g3'),
          teaser: 'a b-pawn with the black king nearby.',
        },
        {
          fen: '8/1k6/8/8/2K5/8/1P6/8 w - - 0 1',
          text: 'Pawn on b2: the key squares are [[a4]], [[b4]] and [[c4]]. Your king holds c4. Gain more ground with the king before the pawn walks up.',
          good: near('b2'),
          teaser: 'pawns further up the board.',
        },
      ],
    },
    {
      rule: 'The rule: for a pawn on its 5th or 6th rank, the key squares are the three squares on each of the next two ranks.',
      exercises: [
        {
          fen: '4k3/8/3K4/4P3/8/8/8/8 w - - 0 1',
          text: 'A pawn on e5 has six key squares: [[d6]] to [[f6]] and [[d7]] to [[f7]]. Your king is on d6, so this is a win. Careful near the corner: leave the black king a move.',
          good: far('e5'),
          teaser: 'a pawn on the 6th rank.',
        },
        {
          fen: '3k4/1K6/2P5/8/8/8/8/8 w - - 0 1',
          text: 'Pawn on c6: its key squares are on the 7th and 8th ranks. Your king on b7 already guards [[c8]], so the pawn can walk in.',
          good: far('c6'),
          teaser: 'an f-pawn with the kings close.',
        },
        {
          fen: '5k2/8/6K1/5P2/8/8/8/8 w - - 0 1',
          text: 'Pawn on f5, king on g6: a key square. Black can only wait. Push when it is safe and watch out for stalemate.',
          good: far('f5'),
          teaser: 'a d-pawn with your king ahead of it.',
        },
        {
          fen: '8/2k5/4K3/3P4/8/8/8/8 w - - 0 1',
          text: 'Pawn on d5, king on [[e6]]. The black king tries to block the pawn, but your king controls the squares it needs.',
          good: far('d5'),
          teaser: 'a knight pawn, a tricky one.',
        },
        {
          fen: '6k1/8/7K/6P1/8/8/8/8 w - - 0 1',
          text: 'Pawn on g5, king on h6. A knight pawn is close to the corner, so stalemate tricks are near. Find the move that keeps the black king in front of nothing.',
          good: far('g5'),
          teaser: 'your king starts away from the key squares.',
        },
      ],
    },
    {
      rule: 'The rule: walk your king to a key square before you push. The pawn can wait; a late king can not.',
      exercises: [
        {
          fen: '8/8/5k2/8/3PK3/8/8/8 w - - 0 1',
          text: 'The key squares of d4 are [[c6]], [[d6]] and [[e6]]. Pushing now lets Black block. Take the road there with your king first.',
          good: near('d4'),
          arrow: 'e4d5',
          teaser: 'a pawn on its starting square.',
        },
        {
          fen: '8/3k4/8/8/8/8/3P1K2/8 w - - 0 1',
          text: 'Pawn on d2: the key squares are [[c4]], [[d4]] and [[e4]]. Your king is two steps away and so is Black. Get going.',
          good: near('d2'),
          arrow: 'f2e3',
          teaser: 'an e-pawn with the black king on the other side.',
        },
        {
          fen: '8/6k1/8/8/4PK2/8/8/8 w - - 0 1',
          text: 'Pawn on e4: aim for [[d6]], [[e6]] or [[f6]]. Your king goes first; the pawn stays where your king can still protect it.',
          good: near('e4'),
          arrow: 'f4e5',
          teaser: 'a c-pawn on its first square.',
        },
        {
          fen: '8/3k4/8/8/8/8/2P1K3/8 w - - 0 1',
          text: 'Pawn on c2, so the key squares are [[b4]], [[c4]] and [[d4]]. A pawn move now wastes time. Bring the king.',
          good: near('c2'),
          arrow: 'e2d3',
          teaser: 'one more race to the key squares.',
        },
        {
          fen: '8/8/2k5/8/3PK3/8/8/8 w - - 0 1',
          text: 'Black stands near [[c6]] and [[d6]]. Only one king move keeps a key square in reach. Find it.',
          good: near('d4'),
          arrow: 'e4e5',
          teaser: 'now you defend as Black.',
        },
      ],
    },
    {
      rule: 'The rule: when you defend, keep your king on or next to the key squares, so the white king can never step onto one.',
      exercises: [
        {
          fen: '8/3k4/8/8/4K3/2P5/8/8 b - - 0 1',
          text: 'White wants [[b5]], [[c5]] or [[d5]]. Get your king next to them now and the pawn never promotes.',
          good: near('c3'),
          arrow: 'd7c6',
          teaser: 'a b-pawn and a white king in the center.',
        },
        {
          fen: '8/5k2/8/8/4K3/1P6/8/8 b - - 0 1',
          text: "White's king is heading for [[c5]]. Stand right in front of it, two squares away, and it can't get past.",
          good: near('b3'),
          arrow: 'f7e6',
          teaser: 'a pawn on the 4th rank.',
        },
        {
          fen: '8/8/3k4/8/1P6/K7/8/8 b - - 0 1',
          text: 'Pawn on b4: the key squares are [[a6]], [[b6]] and [[c6]]. The simplest defense is to stand on one yourself.',
          good: near('b4'),
          arrow: 'd6c6',
          teaser: 'block the key squares head on.',
        },
        {
          fen: '8/8/2k5/8/4K3/2P5/8/8 b - - 0 1',
          text: "White's king is one step from [[d5]]. Only one move keeps it out. Look at the key squares, not at the pawn.",
          good: near('c3'),
          teaser: 'the white king right next to its pawn.',
        },
        {
          fen: '8/8/3k4/8/8/1KP5/8/8 b - - 0 1',
          text: 'The white king is close to its pawn, but the key squares [[b5]], [[c5]] and [[d5]] are still empty. Claim them first.',
          good: near('c3'),
          teaser: 'races: count the moves.',
        },
      ],
    },
    {
      rule: 'Races: count the moves. A king that reaches a key square, or the square in front of the pawn, first decides the game.',
      exercises: [
        {
          fen: '8/8/1K6/8/5P2/5k2/8/8 w - - 0 1',
          text: 'Your king is far away and Black is right next to the pawn. This one is a pure race: can the black king catch the pawn if it runs?',
          teaser: 'shoulder the black king away.',
        },
        {
          fen: '4k3/8/8/5K2/1P6/8/8/8 w - - 0 1',
          text: 'The b-pawn runs alone. Use your king to keep the black king from reaching it: step between them.',
          teaser: 'your king against the clock.',
        },
        {
          fen: '8/1k6/8/K7/3P4/8/8/8 w - - 0 1',
          text: 'Pawn on d4: the key squares are [[c6]], [[d6]] and [[e6]]. Black is close to them. Find the one king move that still gets there first.',
          good: near('d4'),
          teaser: 'now catch a runaway pawn as Black.',
        },
        {
          fen: '8/8/1P6/4k3/8/8/8/6K1 b - - 0 1',
          text: 'The pawn on b6 is three steps from promoting. Your king has to get in front of it in time. Every move counts.',
          teaser: 'one last race, as Black again.',
        },
        {
          fen: '6k1/8/8/8/8/8/3P3K/8 b - - 0 1',
          text: "White's king is far from its pawn. Head for the key squares of d2, [[c4]] to [[e4]], or the squares in front of the pawn, before it does.",
          teaser: '',
        },
      ],
    },
  ],
  opposition: [
    {
      rule: 'The *opposition*: kings on the same line with one square between. Whoever has to move must step aside and let the other king pass.',
      exercises: [
        {
          fen: '8/8/8/4k3/8/5K2/4P3/8 w - - 0 1',
          text: 'Put your king straight in front of the black one with one square between: [[Ke3]]. Now Black has to move and give way.',
          circles: ['e3', 'e5'],
          arrow: 'f3e3',
          teaser: 'take the opposition in the middle of the board.',
        },
        {
          fen: '8/8/4k3/8/3K4/5P2/8/8 w - - 0 1',
          text: 'Kings two files apart. One step takes the opposition and pushes the black king back. Which one?',
          arrow: 'd4e4',
          teaser: 'the opposition with a d-pawn.',
        },
        {
          fen: '8/3k4/8/2K5/8/3P4/8/8 w - - 0 1',
          text: 'Face the black king on the d-file with one square between. Then each time it steps aside, you step forward.',
          arrow: 'c5d5',
          teaser: 'close to the last rank.',
        },
        {
          fen: '4k3/8/5K2/4P3/8/8/8/8 w - - 0 1',
          text: 'Near the edge the opposition still decides. Take it with [[Ke6]] and the black king has to leave e8.',
          circles: ['e6', 'e8'],
          arrow: 'f6e6',
          teaser: 'a b-pawn.',
        },
        {
          fen: '2k5/8/3K4/8/1P6/8/8/8 w - - 0 1',
          text: 'Your king is ahead of its pawn. Take the opposition on the c-file and walk the black king off the key squares.',
          arrow: 'd6c6',
          teaser: 'now you defend and take the opposition yourself.',
        },
      ],
    },
    {
      rule: 'Defending: take the opposition yourself. Face the white king with one square between and it can never get past.',
      exercises: [
        {
          fen: '8/4k3/8/8/4K3/3P4/8/8 b - - 0 1',
          text: 'The white king is on e4. Answer with [[Ke6]]: kings face each other and White has to move.',
          circles: ['e4', 'e6'],
          arrow: 'e7e6',
          teaser: 'the same idea on the g-file.',
        },
        {
          fen: '8/6k1/8/8/6K1/6P1/8/8 b - - 0 1',
          text: 'Same picture on the g-file: step straight towards the white king, one square between.',
          arrow: 'g7g6',
          teaser: 'with your king on the back rank.',
        },
        {
          fen: '4k3/8/8/4K3/2P5/8/8/8 b - - 0 1',
          text: 'White is on e5. From the back rank, one step forward takes the opposition.',
          arrow: 'e8e7',
          teaser: 'meet the white king further up.',
        },
        {
          fen: '8/8/4k3/8/8/4K3/5P2/8 b - - 0 1',
          text: 'Go and meet the king: [[Ke5]] keeps it on the third rank.',
          arrow: 'e6e5',
          teaser: 'one more, on the d-file.',
        },
        {
          fen: '8/8/2k5/8/3K4/2P5/8/8 b - - 0 1',
          text: "The white king sits on d4 and eyes the key squares. Stand opposite it and it can't come in.",
          arrow: 'c6d6',
          teaser: 'the opposition from far away.',
        },
      ],
    },
    {
      rule: 'Far away counts too. Kings on one file with three squares between hold the *distant opposition*, and it turns into the close one as they meet.',
      exercises: [
        {
          fen: '8/8/4k3/8/8/8/3KP3/8 b - - 0 1',
          text: 'The white king is on d2. Put yours on the same file with three squares between: [[Kd6]].',
          circles: ['d2', 'd6'],
          arrow: 'e6d6',
          teaser: 'from the back rank.',
        },
        {
          fen: '2k5/8/8/8/8/3KP3/8/8 b - - 0 1',
          text: 'White on d3, you on c8. Which square faces d3 with three squares between?',
          arrow: 'c8d7',
          teaser: 'the e-file.',
        },
        {
          fen: '3k4/8/8/8/8/4K1P1/8/8 b - - 0 1',
          text: 'White is on e3. Find the square on the e-file that keeps the distant opposition.',
          arrow: 'd8e7',
          teaser: 'a c-file one.',
        },
        {
          fen: '8/1k6/8/8/8/2KP4/8/8 b - - 0 1',
          text: 'The white king is on c3. Line up on the c-file, three squares apart.',
          arrow: 'b7c7',
          teaser: 'one more with the king on the back rank.',
        },
        {
          fen: '5k2/8/8/8/2P1K3/8/8/8 b - - 0 1',
          text: 'White is on e4. Three squares between means e8. Hold it, then keep facing the king as it comes.',
          arrow: 'f8e8',
          teaser: 'win against the opposition by going round.',
        },
      ],
    },
    {
      rule: 'Outflanking: when the defender holds the opposition, step to the side and go round, towards the squares next to your pawn.',
      exercises: [
        {
          fen: '8/4k3/2P5/4K3/8/8/8/8 w - - 0 1',
          text: 'Black faces your king. Going forward is blocked, so step sideways towards the pawn with [[Kd5]].',
          arrow: 'e5d5',
          teaser: 'outflank on the other side.',
        },
        {
          fen: '8/5k2/3P4/5K2/8/8/8/8 w - - 0 1',
          text: 'Same idea, the pawn is on d6. Step towards it and support it from the side.',
          arrow: 'f5e5',
          teaser: 'an e-pawn.',
        },
        {
          fen: '8/2k5/4P3/2K5/8/8/8/8 w - - 0 1',
          text: 'Your pawn on e6 needs help. Go round the black king by stepping towards it.',
          arrow: 'c5d5',
          teaser: 'near the h-file.',
        },
        {
          fen: '8/6k1/4P3/6K1/8/8/8/8 w - - 0 1',
          text: 'The black king faces you. One step sideways and your king supports the pawn.',
          arrow: 'g5f5',
          teaser: 'one more turning move.',
        },
        {
          fen: '8/3k4/5P2/3K4/8/8/8/8 w - - 0 1',
          text: 'Pawn on f6, kings facing each other. Step to the side your pawn is on.',
          arrow: 'd5e5',
          teaser: 'mixed positions and an exception.',
        },
      ],
    },
    {
      rule: 'Mixed, with one exception: a rook pawn is a draw once the defending king reaches the corner in front of it.',
      exercises: [
        {
          fen: '8/k7/8/1K6/1P6/8/8/8 b - - 0 1',
          text: 'Defend: take the opposition against the king on b5.',
          arrow: 'a7b7',
          teaser: 'attack this time.',
        },
        {
          fen: '1k6/8/K7/2P5/8/8/8/8 w - - 0 1',
          text: 'Your king is near the c-pawn, but Black guards the 8th rank. Take the opposition.',
          arrow: 'a6b6',
          teaser: 'distant opposition in the corner.',
        },
        {
          fen: 'k7/8/8/8/1K2P3/8/8/8 b - - 0 1',
          text: 'White on b4, you on a8. Line up with three squares between, then hold on.',
          arrow: 'a8b8',
          teaser: 'take the opposition from a distance.',
        },
        {
          fen: '8/8/1k6/8/K7/8/4P3/8 w - - 0 1',
          text: 'Your pawn is far away, so first keep the black king busy. Face it on the b-file.',
          arrow: 'a4b4',
          teaser: 'the rook pawn exception.',
        },
        {
          fen: 'k7/8/2K5/P7/8/8/8/8 b - - 0 1',
          text: "A rook pawn and your king in the corner: White can't push you out without stalemate. Stay in the corner.",
          teaser: '',
        },
      ],
    },
  ],
  'rook-endings': [
    {
      rule: 'Philidor defense: your king in front of the pawn, your rook on your 3rd rank (the 6th) until the pawn steps onto it.',
      exercises: [
        {
          fen: '4k3/R7/1r6/3KP3/8/8/8/8 b - - 0 1',
          text: "Your rook on the 6th rank keeps the white king from coming forward. Keep it on that rank and wait. Don't let the king in.",
          circles: ['b6'],
          teaser: 'a d-pawn.',
        },
        {
          fen: '3k4/7R/6r1/2KP4/8/8/8/8 b - - 0 1',
          text: 'Same setup on the other wing. Your rook guards the 6th rank; your king blocks the pawn.',
          circles: ['g6'],
          teaser: 'an f-pawn.',
        },
        {
          fen: '5k2/R7/1r6/4KP2/8/8/8/8 b - - 0 1',
          text: 'The white king wants e6 or f6. Your rook on the 6th says no.',
          circles: ['b6'],
          teaser: 'a c-pawn.',
        },
        {
          fen: '2k5/7R/6r1/2PK4/8/8/8/8 b - - 0 1',
          text: 'Pawn on c5. Keep the rook on the 6th rank; checks from the side are fine too.',
          circles: ['g6'],
          teaser: 'the white king ahead of its pawn.',
        },
        {
          fen: '4k3/R7/1r6/4PK2/8/8/8/8 b - - 0 1',
          text: 'Calm defense wins the half point: rook on the 6th, king in front of the pawn.',
          circles: ['b6'],
          teaser: 'what to do once the pawn reaches the 6th.',
        },
      ],
    },
    {
      rule: "Once the pawn steps onto your rook's rank, drop the rook to the bottom and check the king from behind. It has nowhere to hide.",
      exercises: [
        {
          fen: '4k3/R7/1r2P3/3K4/8/8/8/8 b - - 0 1',
          text: 'The pawn moved to e6, so the white king has no shelter left. [[Rb1]], then check from behind forever.',
          arrow: 'b6b1',
          teaser: 'the other wing.',
        },
        {
          fen: '3k4/7R/3P2r1/2K5/8/8/8/8 b - - 0 1',
          text: 'Pawn on d6. Drop the rook all the way down and start checking.',
          arrow: 'g6g1',
          teaser: 'an f-pawn.',
        },
        {
          fen: '5k2/R7/1r3P2/4K3/8/8/8/8 b - - 0 1',
          text: 'The f-pawn stepped up. Rook to the 1st rank, then checks.',
          arrow: 'b6b1',
          teaser: 'a c-pawn.',
        },
        {
          fen: '2k5/7R/2P3r1/1K6/8/8/8/8 b - - 0 1',
          text: 'Pawn on c6. Only a few moves hold here: get the rook behind the king.',
          arrow: 'g6g1',
          teaser: 'one more.',
        },
        {
          fen: '5k2/7R/r4P2/4K3/8/8/8/8 b - - 0 1',
          text: 'Same story: rook down, checks from behind.',
          arrow: 'a6a1',
          teaser: 'switch sides: win the Lucena position.',
        },
      ],
    },
    {
      rule: 'Lucena: pawn on the 7th, your king in front of it, theirs cut off. Push their king one more file away, then build a bridge with your rook on the 4th rank.',
      exercises: [
        {
          fen: '3K4/3P1k2/8/8/8/8/r7/4R3 w - - 0 1',
          text: 'Check first: [[Rf1+]] drives the king one more file away. Then [[Rf4]] builds the bridge, and your king walks out.',
          arrow: 'e1f1',
          teaser: 'a c-pawn.',
        },
        {
          fen: '2K5/2P1k3/8/8/8/8/r7/3R4 w - - 0 1',
          text: 'Same plan with a c-pawn: check the king away, rook to the 4th, king out, block the checks.',
          arrow: 'd1e1',
          teaser: 'the other side of the board.',
        },
        {
          fen: '4K3/2k1P3/8/8/8/8/7r/3R4 w - - 0 1',
          text: 'Here the black king is on the queenside. Check it further away towards the a-file first.',
          arrow: 'd1c1',
          teaser: 'an f-pawn.',
        },
        {
          fen: '5K2/3k1P2/8/8/8/8/7r/4R3 w - - 0 1',
          text: 'The f-pawn version. Check, bridge, walk out.',
          arrow: 'e1d1',
          teaser: 'a b-pawn.',
        },
        {
          fen: '1K6/1P1k4/8/8/8/8/r7/2R5 w - - 0 1',
          text: 'Near the edge the plan is the same. Push the king away from the pawn, then the bridge.',
          arrow: 'c1d1',
          teaser: 'start with the rook already on the 4th.',
        },
      ],
    },
    {
      rule: 'Build the bridge: with your rook on the 4th rank, a check pushes their king away and leaves the rook ready to block.',
      exercises: [
        {
          fen: '3K4/3P1k2/8/8/4R3/8/r7/8 w - - 0 1',
          text: '[[Rf4+]] does two jobs: it pushes the king away and keeps your rook on the 4th rank, ready to block the checks.',
          arrow: 'e4f4',
          teaser: 'a c-pawn.',
        },
        {
          fen: '2K5/2P1k3/8/8/3R4/8/r7/8 w - - 0 1',
          text: 'Check along the 4th rank, then bring the king out to the side.',
          arrow: 'd4e4',
          teaser: 'the queenside.',
        },
        {
          fen: '4K3/2k1P3/8/8/3R4/8/7r/8 w - - 0 1',
          text: 'Check the king towards the a-file and keep the rook on the 4th.',
          arrow: 'd4c4',
          teaser: 'an f-pawn.',
        },
        {
          fen: '5K2/3k1P2/8/8/4R3/8/7r/8 w - - 0 1',
          text: 'The bridge on the f-file: check, then king out, then block.',
          arrow: 'e4d4',
          teaser: 'a b-pawn.',
        },
        {
          fen: '1K6/1P1k4/8/8/2R5/8/r7/8 w - - 0 1',
          text: 'Push the king to the e-file and the b-pawn promotes.',
          arrow: 'c4d4',
          teaser: 'mixed rook endings.',
        },
      ],
    },
    {
      rule: 'Mixed: win the Lucena, hold the Philidor. Ask yourself first which one you are in.',
      exercises: [
        {
          fen: '6K1/4k1P1/8/8/8/8/7r/5R2 w - - 0 1',
          text: 'A g-pawn Lucena. The black king is close: check it away first.',
          arrow: 'f1e1',
          teaser: 'the bridge with a g-pawn.',
        },
        {
          fen: '6K1/4k1P1/8/8/5R2/8/7r/8 w - - 0 1',
          text: 'Your rook already stands on the 4th rank. Check and build.',
          arrow: 'f4e4',
          teaser: 'defend a Philidor.',
        },
        {
          fen: '3k4/7R/8/2KP4/8/8/8/6r1 b - - 0 1',
          text: 'Your rook is low and the pawn is still on the 5th. Bring the rook back to the 6th rank in time.',
          arrow: 'g1g6',
          teaser: 'another low rook.',
        },
        {
          fen: '4k3/R7/8/3KP3/8/8/8/1r6 b - - 0 1',
          text: 'Several moves hold here. Keep the white king from coming forward, and check from behind once the pawn moves up.',
          teaser: 'one last defense.',
        },
        {
          fen: '2k5/R7/6r1/1KP5/8/8/8/8 b - - 0 1',
          text: 'The classic Philidor setup. Keep the rook on your 3rd rank and wait.',
          circles: ['g6'],
          teaser: '',
        },
      ],
    },
  ],
};

/** One exercise as the browser sees it. */
export function exerciseView(skill: EndgameSkillId, level: number, index: number): EndgameExerciseView {
  const lvl = THEORY[skill][level - 1];
  const ex = lvl?.exercises[index];
  if (!lvl || !ex) throw new TRPCError({ code: 'NOT_FOUND', message: 'That exercise does not exist.' });
  const black = ex.fen.split(' ')[1] === 'b';
  const following = lvl.exercises[index + 1];
  return {
    skill,
    level,
    index,
    fen: ex.fen,
    player: black ? 'black' : 'white',
    goal: black ? 'draw' : 'win',
    result: black ? 'Draw' : 'White wins',
    rule: lvl.rule,
    text: ex.text,
    marks: { ...(ex.good && { good: ex.good }), ...(ex.circles && { circles: ex.circles }) },
    arrow: ex.arrow ? { from: ex.arrow.slice(0, 2), to: ex.arrow.slice(2, 4) } : null,
    next: following && index + 1 < ENDGAME_EXERCISES ? `Next exercise: ${following.teaser}` : null,
  };
}
