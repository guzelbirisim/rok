import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { PieceKind, PieceOwner } from '@rok/rules/chaos';
import type { ChaosConfig } from '@rok/shared';
import { CrownIcon, DicesIcon, SlidersHorizontalIcon, SwordsIcon } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { type CSSProperties, useEffect, useState } from 'react';
import type { IllustrationName } from '@/assets/illustrations';
import { ChaosPieceArt } from '@/boards/ChaosBoardPieces';
import { BOARD_THEMES } from '@/boards/themes';
import { cn } from '@/lib/utils';
import { useSettings } from '@/stores/settings';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { Illustration } from '@/ui/kit/Illustration';
import { Panel } from '@/ui/kit/Panel';
import { describeTimeControl } from '../modes/shared/timeControl';
import { configFor, useSetup } from '../play/setupStore';
import { SWITCH_COPY, VARIANT_COPY } from './copy';
import { mutatorsLabel } from './labels';
import { PickArt } from './PickArt';
import { type ChaosPick, PICK_LABELS } from './presets';

// The lobby's live preview of the picked tile: a few seconds of scripted board that show the rule,
// looping. Positions are written by hand, never played by the engine.

const CAPTIONS: Readonly<Record<ChaosPick, MessageDescriptor>> = {
  surprise: msg`The rules stay a secret until the game starts.`,
  guests: msg`Guest pieces join in. Pac-Man slides off one edge and back on the other!`,
  fog: msg`You only see the squares your pieces can reach.`,
  atomic: msg`A capture blows up every piece next to it, except pawns.`,
  crazyhouse: msg`Pieces you take join your army. Drop them back in!`,
  draft: msg`Spend 39 points on your own army. The other one stays secret.`,
  ffa: msg`3 or 4 armies, everyone for themselves. The last king standing wins.`,
  stays: msg`The winner stays on. The loser goes to the back of the line.`,
  custom: msg`Your mix for the next duel.`,
};

const COLOR_NAMES: Readonly<Record<ChaosConfig['color'], MessageDescriptor>> = {
  white: msg`White`,
  black: msg`Black`,
  random: msg`Random`,
};

/** [column, row] from the top left. Rows past the board are the pocket; negative or past the edge is off the board. */
type Pos = readonly [number, number];

interface Actor {
  id: string;
  kind: PieceKind;
  owner: PieceOwner;
  at: Pos;
  /** Knocked over: lost the duel. */
  down?: boolean;
  crown?: boolean;
  /** Seconds to wait before popping in. */
  delay?: number;
}

type Tone = 'aim' | 'move' | 'blast' | 'drop';

interface Frame {
  /** How long the frame shows, its slide included. */
  ms: number;
  actors: readonly Actor[];
  marks?: readonly Pos[];
  tone?: Tone;
  fog?: readonly Pos[];
  /** A shock ring at this square. */
  blast?: Pos;
  /** Seconds pieces take to slide here; 0 teleports (Pac-Man crossing the edge). */
  glide?: number;
  /** Draft points left. */
  points?: number;
}

interface Scene {
  /** `pocket`: a duel board with Crazyhouse's pocket row under it. `none`: pieces on a plain stage. */
  board: 'duel' | 'pocket' | 'cross' | 'none';
  size: number;
  frames: readonly Frame[];
  /** The one frame shown with reduced motion. */
  still: Frame;
  /** Squares covered as the other army's secret (Draft). */
  secret?: readonly Pos[];
}

/** A square name on a `size` board: `c3`. Rank 0 is the pocket row under the board. */
const sq = (name: string, size = 5): Pos => [name.charCodeAt(0) - 97, size - Number(name.slice(1))];
const squares = (names: string, size = 5): Pos[] => names.split(' ').map((n) => sq(n, size));
const piece = (id: string, kind: PieceKind, owner: PieceOwner, at: Pos, extra?: Partial<Actor>): Actor => ({
  id,
  kind,
  owner,
  at,
  ...extra,
});
const moved = (actors: readonly Actor[], id: string, at: Pos, patch?: Partial<Actor>): Actor[] =>
  actors.map((a) => (a.id === id ? { ...a, at, ...patch } : a));
const without = (actors: readonly Actor[], ...ids: string[]): Actor[] => actors.filter((a) => !ids.includes(a.id));
/** Every square of a `size` board not in `seen`: what fog covers. */
function fogged(seen: string, size = 5): Pos[] {
  const visible = new Set(seen.split(' '));
  const out: Pos[] = [];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (!visible.has(`${String.fromCharCode(97 + col)}${size - row}`)) out.push([col, row]);
    }
  }
  return out;
}

const ATOMIC: Scene = (() => {
  const start = [
    piece('wk', 'k', 'white', sq('d1')),
    piece('wn', 'n', 'white', sq('b2')),
    piece('bk', 'k', 'black', sq('e5')),
    piece('bq', 'q', 'black', sq('c4')),
    piece('br', 'r', 'black', sq('b4')),
    piece('bb', 'b', 'black', sq('d5')),
    piece('bp', 'p', 'black', sq('c5')),
  ];
  const zone = squares('b3 c3 d3 b4 c4 d4 b5 c5 d5');
  const after = without(start, 'wn', 'bq', 'br', 'bb');
  return {
    board: 'duel',
    size: 5,
    frames: [
      { ms: 1100, actors: start, marks: squares('b2 c4'), tone: 'aim' },
      { ms: 450, actors: moved(without(start, 'bq'), 'wn', sq('c4')), marks: squares('b2 c4'), tone: 'move' },
      { ms: 1300, actors: after, marks: zone, tone: 'blast', blast: sq('c4') },
      { ms: 1200, actors: after },
    ],
    still: { ms: 0, actors: start, marks: zone, tone: 'blast' },
  };
})();

const FOG: Scene = (() => {
  const start = [piece('wr', 'r', 'white', sq('a1')), piece('wk', 'k', 'white', sq('e1'))];
  const seesKnight = {
    ms: 1400,
    actors: [...moved(start, 'wr', sq('c1')), piece('bn', 'n', 'black', sq('c3'))],
    fog: fogged('c1 c2 c3 a1 b1 d1 e1 d2 e2'),
  };
  return {
    board: 'duel',
    size: 5,
    frames: [
      { ms: 1300, actors: start, fog: fogged('a1 a2 a3 a4 a5 b1 c1 d1 e1 d2 e2') },
      seesKnight,
      {
        ms: 1600,
        actors: [...moved(start, 'wr', sq('c3')), piece('bp', 'p', 'black', sq('e3'))],
        marks: squares('c1 c3'),
        tone: 'move',
        fog: fogged('c1 c2 c3 c4 c5 a3 b3 d3 e3 d1 d2 e1 e2'),
      },
    ],
    still: seesKnight,
  };
})();

const CRAZYHOUSE: Scene = (() => {
  const start = [
    piece('wb', 'b', 'white', sq('b2')),
    piece('wk', 'k', 'white', sq('e1')),
    piece('bn', 'n', 'black', sq('d4')),
    piece('bk', 'k', 'black', sq('e5')),
    piece('bp', 'p', 'black', sq('b5')),
  ];
  const pocketed = moved(moved(start, 'wb', sq('d4')), 'bn', sq('c0'), { owner: 'white' });
  const empty = squares('a1 b1 c1 d1 a2 b2 c2 d2 e2 a3 b3 c3 d3 e3 a4 b4 c4 e4 a5 c5 d5');
  const ready = { ms: 1000, actors: pocketed, marks: empty, tone: 'drop' } as const;
  return {
    board: 'pocket',
    size: 5,
    frames: [
      { ms: 1000, actors: start, marks: squares('b2 d4'), tone: 'aim' },
      { ms: 700, actors: pocketed, marks: squares('b2 d4'), tone: 'move' },
      ready,
      { ms: 1500, actors: moved(pocketed, 'bn', sq('c4')), marks: [sq('c4')], tone: 'move' },
    ],
    still: ready,
  };
})();

const GUESTS: Scene = (() => {
  const start = [
    piece('ww', 'w', 'white', sq('b3')),
    piece('wk', 'k', 'white', sq('c1')),
    piece('br', 'r', 'black', sq('e3')),
    piece('bk', 'k', 'black', sq('c5')),
  ];
  return {
    board: 'duel',
    size: 5,
    frames: [
      { ms: 1000, actors: start, marks: squares('b3 a3 e3'), tone: 'aim' },
      { ms: 400, actors: moved(start, 'ww', [-1, 2]), glide: 0.38 },
      { ms: 40, actors: moved(start, 'ww', [5, 2]), glide: 0 },
      { ms: 1700, actors: moved(without(start, 'br'), 'ww', sq('e3')), marks: squares('b3 e3'), tone: 'move', glide: 0.38 },
    ],
    still: { ms: 0, actors: start, marks: squares('b3 a3 e3'), tone: 'aim' },
  };
})();

const DRAFT: Scene = (() => {
  const king = [piece('k', 'k', 'white', sq('c1'))];
  const q = [...king, piece('q', 'q', 'white', sq('d1'))];
  const r = [...q, piece('r', 'r', 'white', sq('a1'))];
  const a = [...r, piece('a', 'a', 'white', sq('e1'))];
  const n = [...a, piece('n', 'n', 'white', sq('b1'))];
  const pawns = [...n, ...'abcde'.split('').map((file, i) => piece(`p${file}`, 'p', 'white', sq(`${file}2`), { delay: i * 0.08 }))];
  const done = { ms: 1600, actors: pawns, points: 5 };
  return {
    board: 'duel',
    size: 5,
    secret: squares('a5 b5 c5 d5 e5 a4 b4 c4 d4 e4'),
    frames: [
      { ms: 700, actors: king, points: 39 },
      { ms: 550, actors: q, points: 30 },
      { ms: 550, actors: r, points: 25 },
      { ms: 650, actors: a, points: 13 },
      { ms: 550, actors: n, points: 10 },
      done,
    ],
    still: done,
  };
})();

const FFA: Scene = (() => {
  const back: PieceKind[] = ['r', 'q', 'k', 'b'];
  const army = (owner: PieceOwner, at: (lane: number, depth: number) => Pos): Actor[] =>
    back.flatMap((kind, lane) => [piece(`${owner}${lane}`, kind, owner, at(lane, 0)), piece(`${owner}p${lane}`, 'p', owner, at(lane, 1))]);
  const start = [
    ...army('red', (lane, depth) => [2 + lane, 7 - depth]),
    ...army('blue', (lane, depth) => [depth, 5 - lane]),
    ...army('yellow', (lane, depth) => [5 - lane, depth]),
    ...army('green', (lane, depth) => [7 - depth, 2 + lane]),
  ];
  const red = moved(start, 'redp1', [3, 5]);
  const blue = moved(red, 'bluep2', [2, 3]);
  const yellow = moved(blue, 'yellowp1', [4, 2]);
  const green = moved(yellow, 'greenp2', [5, 4]);
  const last = {
    ms: 1600,
    actors: green,
    marks: [
      [6, 4],
      [5, 4],
    ] as Pos[],
    tone: 'move',
  } as const;
  return {
    board: 'cross',
    size: 8,
    frames: [
      { ms: 700, actors: start },
      {
        ms: 800,
        actors: red,
        marks: [
          [3, 6],
          [3, 5],
        ],
        tone: 'move',
      },
      {
        ms: 800,
        actors: blue,
        marks: [
          [1, 3],
          [2, 3],
        ],
        tone: 'move',
      },
      {
        ms: 800,
        actors: yellow,
        marks: [
          [4, 1],
          [4, 2],
        ],
        tone: 'move',
      },
      last,
    ],
    still: last,
  };
})();

const STAYS: Scene = (() => {
  const start = [
    piece('w', 'k', 'white', [1, 1], { crown: true }),
    piece('b', 'k', 'black', [3, 1]),
    piece('r', 'k', 'red', [1, 3]),
    piece('u', 'k', 'blue', [2, 3]),
    piece('g', 'k', 'green', [3, 3]),
  ];
  const blackOut = moved(start, 'b', [3, 1], { down: true });
  const redIn = moved(moved(moved(moved(blackOut, 'b', [3, 3], { down: false }), 'r', [3, 1]), 'u', [1, 3]), 'g', [2, 3]);
  const whiteOut = moved(redIn, 'w', [1, 1], { down: true });
  const redStays = moved(
    moved(
      moved(moved(moved(whiteOut, 'w', [3, 3], { down: false, crown: false }), 'r', [1, 1], { crown: true }), 'u', [3, 1]),
      'g',
      [1, 3],
    ),
    'b',
    [2, 3],
  );
  const next = { ms: 1400, actors: redIn } as const;
  return {
    board: 'none',
    size: 5,
    frames: [
      { ms: 1100, actors: start },
      { ms: 600, actors: blackOut },
      next,
      { ms: 600, actors: whiteOut },
      { ms: 1500, actors: redStays },
    ],
    still: next,
  };
})();

const SCENES: Readonly<Record<Exclude<ChaosPick, 'surprise' | 'custom'>, Scene>> = {
  guests: GUESTS,
  fog: FOG,
  atomic: ATOMIC,
  crazyhouse: CRAZYHOUSE,
  draft: DRAFT,
  ffa: FFA,
  stays: STAYS,
};

/** Steps through `frames` and starts over, counting rounds. Stays on the first frame while `playing` is false. */
function useFrames(frames: readonly { ms: number }[], playing: boolean): { index: number; round: number } {
  const [at, setAt] = useState({ index: 0, round: 0 });
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(
      () => setAt(({ index, round }) => (index + 1 < frames.length ? { index: index + 1, round } : { index: 0, round: round + 1 })),
      frames[at.index]?.ms ?? 0,
    );
    return () => clearTimeout(timer);
  }, [playing, frames, at]);
  return at;
}

/** ChaosBoard's fog and secret-draft looks, so the preview reads like the real board. */
const FOG_LOOK: CSSProperties = {
  backgroundColor: '#3b3160',
  backgroundImage:
    'radial-gradient(circle at 28% 38%, rgb(255 255 255 / 0.13) 0 20%, transparent 22%), radial-gradient(circle at 66% 62%, rgb(255 255 255 / 0.1) 0 24%, transparent 26%)',
};
const SECRET_LOOK: CSSProperties = {
  backgroundColor: '#2a2150',
  backgroundImage: 'repeating-linear-gradient(135deg, rgb(255 255 255 / 0.06) 0 6px, transparent 6px 12px)',
};
const BLAST_TINT = 'rgb(255 122 26 / 0.6)';
const DROP_GLOW = 'rgb(190 255 60 / 0.38)';

/** One scene, looping; the still frame with reduced motion. `px`: about how big a square is drawn. */
function SceneView({ scene, still, px }: { scene: Scene; still: boolean; px: number }) {
  const { i18n } = useLingui();
  const theme = BOARD_THEMES[useSettings((s) => s.boardTheme)];
  const { index, round } = useFrames(scene.frames, !still);
  const frame = still ? scene.still : (scene.frames[index] ?? scene.still);
  const cols = scene.size;
  const rows = scene.size + (scene.board === 'pocket' ? 1 : 0);
  const box = ([col, row]: Pos): CSSProperties => ({
    left: `${(col / cols) * 100}%`,
    top: `${(row / rows) * 100}%`,
    width: `${100 / cols}%`,
    height: `${100 / rows}%`,
  });
  const tint: Record<Tone, string> = { aim: theme.selected, move: theme.lastMove, blast: BLAST_TINT, drop: DROP_GLOW };
  const glide = frame.glide ?? 0.4;
  const board = scene.board === 'duel' || scene.board === 'pocket';

  const stage = (
    <motion.div
      key={round}
      initial={round > 0 ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
      className={cn('relative w-full', board && 'overflow-hidden rounded-[6px]')}
      style={{ aspectRatio: `${cols} / ${rows}` }}
    >
      {scene.board !== 'none' &&
        Array.from({ length: scene.size * scene.size }, (_, i) => {
          const col = i % scene.size;
          const row = Math.floor(i / scene.size);
          // The cross's cut corners.
          if (scene.board === 'cross' && (col < 2 || col > 5) && (row < 2 || row > 5)) return null;
          const dark = (col + scene.size - 1 - row) % 2 === 0;
          return (
            <span
              key={`${col},${row}`}
              className="absolute"
              style={{
                ...box([col, row]),
                backgroundColor: dark ? theme.dark : theme.light,
                boxShadow: `inset 0 -2px 0 ${dark ? theme.darkShade : theme.lightShade}`,
              }}
            />
          );
        })}
      {scene.board === 'pocket' && (
        <span className="absolute inset-x-0 bottom-0 border-t-3 border-ink bg-muted" style={{ height: `${100 / rows}%` }} />
      )}
      {scene.board === 'none' && (
        <>
          <span className="absolute inset-x-[6%] top-[16%] h-[28%] rounded-[12px] border-3 border-ink bg-muted" />
          <span className="absolute top-[24%] left-[42%] size-[16%] text-star">
            <SwordsIcon className="size-full drop-shadow-[0_2px_0_var(--ink)]" strokeWidth={2.4} />
          </span>
          <span className="absolute inset-x-[14%] top-[57%] h-[26%] rounded-[12px] border-3 border-dashed border-muted-foreground/40" />
        </>
      )}
      {scene.secret?.map((pos) => (
        <span key={pos.join()} className="absolute" style={{ ...box(pos), ...SECRET_LOOK }} />
      ))}
      <AnimatePresence initial={false}>
        {frame.marks?.map((pos) => (
          <motion.span
            key={`${frame.tone}${pos.join()}`}
            className="absolute"
            style={{ ...box(pos), backgroundColor: tint[frame.tone ?? 'move'] }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
          />
        ))}
      </AnimatePresence>
      <AnimatePresence initial={false}>
        {frame.actors.map((a) => {
          const at = { left: `${(a.at[0] / cols) * 100}%`, top: `${(a.at[1] / rows) * 100}%` };
          return (
            <motion.span
              key={a.id}
              className="absolute p-[0.4%]"
              style={{ width: `${100 / cols}%`, height: `${100 / rows}%` }}
              initial={{ ...at, scale: 0, opacity: 0 }}
              animate={{ ...at, scale: 1, opacity: a.down ? 0.6 : 1, rotate: a.down ? -80 : 0 }}
              exit={{ scale: 1.5, opacity: 0, transition: { duration: 0.3, delay: 0.15 } }}
              transition={{
                left: { duration: glide, ease: glide === 0 ? 'linear' : 'easeInOut' },
                top: { duration: glide, ease: 'easeInOut' },
                default: { type: 'spring', stiffness: 420, damping: 20, delay: a.delay ?? 0 },
              }}
            >
              <ChaosPieceArt kind={a.kind} owner={a.owner} px={px} />
              <AnimatePresence>
                {a.crown && (
                  <motion.span
                    className="absolute -top-[34%] left-[25%] size-1/2 text-star"
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    exit={{ scale: 0 }}
                  >
                    <CrownIcon className="size-full fill-star drop-shadow-[0_2px_0_var(--ink)]" strokeWidth={2.4} />
                  </motion.span>
                )}
              </AnimatePresence>
            </motion.span>
          );
        })}
      </AnimatePresence>
      <AnimatePresence initial={false}>
        {frame.fog?.map((pos) => (
          <motion.span
            key={pos.join()}
            className="absolute"
            style={{ ...box(pos), ...FOG_LOOK }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4 }}
          />
        ))}
      </AnimatePresence>
      {frame.blast && (
        <motion.span
          key={`blast${round}`}
          className="absolute aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-warning"
          style={{
            left: `${((frame.blast[0] + 0.5) / cols) * 100}%`,
            top: `${((frame.blast[1] + 0.5) / rows) * 100}%`,
            width: `${300 / cols}%`,
          }}
          initial={{ scale: 0.2, opacity: 1 }}
          animate={{ scale: 1.25, opacity: 0 }}
          transition={{ duration: 0.8, ease: 'easeOut' }}
        />
      )}
      {frame.points !== undefined && (
        <span
          className="absolute inset-x-0 flex items-center justify-center"
          style={{ top: `${(2 / rows) * 100}%`, height: `${100 / rows}%` }}
        >
          <motion.span key={frame.points} initial={{ scale: 1.4 }} animate={{ scale: 1 }}>
            <Chip tint="star">{i18n.number(frame.points)}</Chip>
          </motion.span>
        </span>
      )}
    </motion.div>
  );

  if (!board) return stage;
  return (
    <div
      className="rounded-[12px] border-3 border-ink p-[4%]"
      style={{ backgroundColor: theme.frame, boxShadow: `0 5px 0 ${theme.frameEdge}${theme.glow ? `, ${theme.glow}` : ''}` }}
    >
      {stage}
    </div>
  );
}

const REEL = ['guests', 'fog', 'atomic', 'crazyhouse', 'draft'] as const;
/** Fast flips that slow down, then a long stop on the one that came up. */
const SPINS = [70, 70, 80, 90, 110, 140, 180, 240, 1500].map((ms) => ({ ms }));

/** Surprise: the duel tiles flip by like a slot machine and land on one. */
function SurpriseReel({ still, big }: { still: boolean; big: boolean }) {
  const { t } = useLingui();
  const { index, round } = useFrames(SPINS, !still);
  const landed = still || index === SPINS.length - 1;
  const pick = still ? 'atomic' : REEL[(round * 2 + index) % REEL.length]!;
  return (
    <div className="flex aspect-square flex-col items-center justify-center gap-[5%] rounded-[12px] border-3 border-ink bg-muted">
      <motion.span
        className="size-[24%] text-star"
        animate={landed ? { rotate: 0, y: 0 } : { rotate: [0, -24, 18, 0], y: [0, -6, 0] }}
        transition={landed ? { duration: 0.2 } : { duration: 0.35, repeat: Infinity }}
      >
        <DicesIcon className="size-full drop-shadow-[0_3px_0_var(--ink)]" strokeWidth={2.2} />
      </motion.span>
      <span
        className={cn(
          'flex size-[46%] items-center justify-center overflow-hidden rounded-[12px] border-3 border-ink bg-card transition-shadow',
          landed && 'shadow-[0_0_0_3px_var(--star)]',
        )}
      >
        <motion.span
          key={`${round}-${index}`}
          className={big ? 'scale-200' : undefined}
          initial={still ? false : { y: landed ? -12 : -24, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={landed ? { type: 'spring', stiffness: 420, damping: 14 } : { duration: 0.06 }}
        >
          <PickArt pick={pick} />
        </motion.span>
      </span>
      {big && <span className="arcade-label h-5 text-sm">{t(PICK_LABELS[pick])}</span>}
    </div>
  );
}

/** Custom: what the duel tile sends, one line each. */
function CustomSummary({ wide, onCustomize }: { wide: boolean; onCustomize: () => void }) {
  const { t } = useLingui();
  const config = configFor(
    useSetup((s) => s.configs),
    'chaos',
  );
  const m = config.mutators;
  const color = t(COLOR_NAMES[config.color]);
  const items: { key: string; illustration: IllustrationName; label: string }[] = [
    ...(m === 'roll'
      ? [{ key: 'roll', illustration: 'dizzyFace' as const, label: mutatorsLabel('roll') }]
      : [
          { key: m.variant, illustration: VARIANT_COPY[m.variant].illustration, label: t(VARIANT_COPY[m.variant].name) },
          ...(['guests', 'fog', 'draft'] as const)
            .filter((k) => m[k])
            .map((k) => ({ key: k, illustration: SWITCH_COPY[k].illustration, label: t(SWITCH_COPY[k].name) })),
        ]),
    { key: 'clock', illustration: 'hourglass', label: t(describeTimeControl(config.timeControl)) },
    { key: 'color', illustration: 'chessPawn', label: t`Your color: ${color}` },
  ];
  return (
    <>
      <ul className={cn('flex', wide ? 'flex-col gap-y-2' : 'flex-wrap gap-x-3 gap-y-1')}>
        {items.map((item, i) => (
          <motion.li
            key={item.key}
            className={cn(
              'flex min-w-0 items-center font-bold',
              wide ? 'gap-3 rounded-[14px] border-3 border-ink bg-muted p-2' : 'gap-1 text-sm',
            )}
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: i * 0.08 }}
          >
            <Illustration name={item.illustration} className={wide ? 'size-9' : 'size-6'} />
            <span className="truncate">{item.label}</span>
          </motion.li>
        ))}
      </ul>
      <Button variant="quiet" size="sm" className="self-start" onClick={onCustomize}>
        <SlidersHorizontalIcon /> <Trans>Change rules</Trans>
      </Button>
    </>
  );
}

/**
 * The picked tile, played out: a looping little board beside the lobby on wide screens (`wide`), a
 * small card under the tiles otherwise. Custom lists its settings instead.
 */
export function ChaosPreview({ pick, wide, onCustomize }: { pick: ChaosPick; wide: boolean; onCustomize: () => void }) {
  const { t } = useLingui();
  const still = useReducedMotion() ?? false;
  const title = <h2 className="arcade-label text-sm text-accent">{t(PICK_LABELS[pick])}</h2>;
  const caption = <p className="text-sm font-semibold text-muted-foreground">{t(CAPTIONS[pick])}</p>;
  const picture =
    pick === 'custom' ? null : (
      <div aria-hidden className={wide ? 'w-full max-w-[calc(100dvh-19rem)] min-w-40 self-center' : 'w-28 shrink-0'}>
        {pick === 'surprise' ? (
          <SurpriseReel still={still} big={wide} />
        ) : (
          <SceneView key={pick} scene={SCENES[pick]} still={still} px={wide ? 48 : 18} />
        )}
      </div>
    );
  return (
    <MotionConfig reducedMotion="user">
      {pick === 'custom' ? (
        <Panel className={cn('flex flex-col', wide ? 'gap-y-3 p-4' : 'gap-y-2 p-3')}>
          {title}
          {caption}
          <CustomSummary wide={wide} onCustomize={onCustomize} />
        </Panel>
      ) : wide ? (
        <Panel className="flex flex-col gap-y-3 p-4">
          {title}
          {picture}
          {caption}
        </Panel>
      ) : (
        <Panel className="flex items-center gap-3 p-3">
          {picture}
          <div className="flex min-w-0 flex-col gap-1">
            {title}
            {caption}
          </div>
        </Panel>
      )}
    </MotionConfig>
  );
}
