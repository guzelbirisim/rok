import type { StickerId } from '@rok/shared';
import { type ComponentType, createContext, type ReactNode, type SVGProps, useContext, useId } from 'react';
import './characters.css';

/*
 * The Rok crew: animated characters for reactions (Rok the lime rook, the King, a Pawn and a Knight). Each is
 * a 100x100 SVG drawn here and animated by `characters.css`. With no animation running (reduced motion, or idle
 * in the picker) every part rests in its key pose, so the still frame tells the same story.
 */

const INK = '#0b0520';
type Paint = 'lime' | 'sky' | 'grape' | 'orange' | 'gold' | 'glove' | 'tear';

/** Toy look: each color is a soft diagonal gradient, light at the top left. */
const SHADES: Record<Paint, readonly [string, string, string]> = {
  lime: ['#ecffb0', '#b8ff3c', '#68ad08'],
  sky: ['#d4faff', '#3ce0ff', '#0f8fb0'],
  grape: ['#e3dbff', '#9c87f0', '#5a3fc0'],
  orange: ['#ffcf94', '#ff7a1a', '#b84a00'],
  gold: ['#fff8c9', '#ffe14d', '#e09b00'],
  glove: ['#ffffff', '#ffffff', '#c9c0ee'],
  tear: ['#e8fdff', '#7aeaff', '#3ce0ff'],
};

/** Ids are per drawing (`useId`), so many characters on one page never share a gradient. */
const PaintContext = createContext((paint: Paint) => SHADES[paint][1]);

const outline = (width = 3.5) =>
  ({ stroke: INK, strokeWidth: width, strokeLinejoin: 'round', strokeLinecap: 'round' }) as const satisfies SVGProps<SVGElement>;

function Drawing({ name, children }: { name: string; children: ReactNode }) {
  const id = useId();
  const url = (paint: Paint) => `url(#${id}${paint})`;
  return (
    <svg viewBox="0 0 100 100" aria-hidden className={`rok-char rok-${name}`}>
      <defs>
        {Object.entries(SHADES).map(([paint, [light, mid, dark]]) => (
          <linearGradient key={paint} id={`${id}${paint}`} x1="0" y1="0" x2=".7" y2="1">
            <stop offset="0" stopColor={light} />
            <stop offset=".42" stopColor={mid} />
            <stop offset="1" stopColor={dark} />
          </linearGradient>
        ))}
      </defs>
      <PaintContext value={url}>{children}</PaintContext>
    </svg>
  );
}

/** A solid part: its ink drop shadow, then its shaded shapes. */
function Piece({ shape, paint }: { shape: ReactNode; paint: Paint }) {
  const fill = useContext(PaintContext);
  return (
    <>
      <g transform="translate(0 3.5)" fill={INK} {...outline()}>
        {shape}
      </g>
      <g fill={fill(paint)} {...outline()}>
        {shape}
      </g>
    </>
  );
}

const Gloss = ({ d }: { d: string }) => <path d={d} fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" opacity={0.65} />;

/** Comic motion lines: yellow over ink. */
const Lines = ({ d }: { d: string }) => (
  <>
    <path d={d} fill="none" {...outline(7.5)} />
    <path d={d} fill="none" stroke="#ffe14d" strokeWidth={3.5} strokeLinecap="round" />
  </>
);

function Drop({ x, y }: { x: number; y: number }) {
  const fill = useContext(PaintContext);
  return <path d={`M${x} ${y - 7}q5.5 7 0 10.5q-5.5-3.5 0-10.5z`} fill={fill('tear')} {...outline(2.4)} />;
}

function Sparkle({ x, y, r }: { x: number; y: number; r: number }) {
  const d = `M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z`;
  return <path d={d} fill="#ffe14d" {...outline(2.4)} />;
}

/**
 * A big glossy eye; `px`/`py` move the pupil (class `pu`, so an animation can make it look around). `cyan`: Rok's
 * own eyes are cyan, the mascot's mark.
 */
function Eye(props: { x: number; y: number; r?: number; px?: number; py?: number; pr?: number; cyan?: boolean }) {
  const { x, y, r = 6.5, px = 0, py = 0, pr = 3.3, cyan = false } = props;
  const [cx, cy] = [x + px, y + py];
  return (
    <>
      <circle cx={x} cy={y} r={r} fill="#fff" {...outline(2.6)} />
      <g className="pu">
        {cyan ? (
          <>
            <circle cx={cx} cy={cy} r={pr * 1.15} fill="#3ce0ff" {...outline(1.4)} />
            <circle cx={cx} cy={cy} r={pr * 0.55} fill={INK} />
          </>
        ) : (
          <circle cx={cx} cy={cy} r={pr} fill={INK} />
        )}
        <circle cx={cx + pr * 0.38} cy={cy - pr * 0.4} r={pr * 0.36} fill="#fff" />
      </g>
    </>
  );
}

const Cheeks = ({ y, left, right }: { y: number; left: number; right: number }) => (
  <>
    <ellipse cx={left} cy={y} rx={3.2} ry={2} fill="#ff4fd8" opacity={0.55} />
    <ellipse cx={right} cy={y} rx={3.2} ry={2} fill="#ff4fd8" opacity={0.55} />
  </>
);

/** A puff of steam: overlapping circles, outlined as one cloud. */
function Puff({ x, y, flip }: { x: number; y: number; flip?: boolean }) {
  const s = flip ? -1 : 1;
  const circles = (
    <>
      <circle cx={x} cy={y} r={5} />
      <circle cx={x + 4 * s} cy={y - 5} r={4} />
      <circle cx={x - s} cy={y - 9} r={3} />
    </>
  );
  return (
    <>
      <g fill={INK} stroke={INK} strokeWidth={5}>
        {circles}
      </g>
      <g fill="#fff">{circles}</g>
    </>
  );
}

/** Display-font lettering (GG, ?), so it matches the app's titles. */
const Letters = ({ x, y, size, fill, children }: { x: number; y: number; size: number; fill: string; children: string }) => (
  <text x={x} y={y} fontSize={size} textAnchor="middle" fill={fill} style={{ fontFamily: 'var(--display-font)' }}>
    {children}
  </text>
);

const SHAPES = {
  rook: <path d="M30 20h9v6h6.5v-6h9v6h6.5v-6h9v13q0 3-3 5v30q0 2 3 4l3 3v9H27v-9l3-3q3-2 3-4V38q-3-2-3-5z" />,
  pawn: (
    <>
      <path d="M38 52h24q-1 14 12 22v10H26v-10q13-8 12-22z" />
      <rect x={34} y={46} width={32} height={8} rx={4} />
      <circle cx={50} cy={32} r={17} />
    </>
  ),
  king: (
    <>
      <path d="M36 62h28q0 12 10 14v8H26v-8q10-2 10-14z" />
      <rect x={32} y={58} width={36} height={8} rx={4} />
      <circle cx={50} cy={42} r={18} />
    </>
  ),
  crown: (
    <>
      <path d="M34 28l2-14 8 7 6-10 6 10 8-7 2 14z" />
      <circle cx={50} cy={8} r={3.2} />
    </>
  ),
  knight: (
    <path d="M36 82C36 72 40 66 46 62L30 60C22 59 18 53 20 47L30 30C34 22 42 17 50 16L54 8L59 17C70 21 76 32 76 46C76 62 70 72 72 82Z" />
  ),
  knightBase: <rect x={26} y={80} width={52} height={9} rx={4} />,
  glove: (
    <>
      <path d="M69 51V37q0-5 4.5-5t4.5 5v14z" />
      <rect x={65} y={49} width={20} height={17} rx={6} />
    </>
  ),
};

const MANE = 'M59.5 18.5q11 6 13.5 21t-1.5 30';
const ROOK_GLOSS = 'M33.5 22.5v3M36.5 59v7';
const PAWN_GLOSS = 'M30.5 78.5h6M40.5 57.5q-.5 6-2 10';

function Rook({ children }: { children: ReactNode }) {
  return (
    <>
      <Piece shape={SHAPES.rook} paint="lime" />
      <Gloss d={ROOK_GLOSS} />
      {children}
    </>
  );
}

function Pawn({ children }: { children: ReactNode }) {
  return (
    <>
      <Piece shape={SHAPES.pawn} paint="sky" />
      <Gloss d={PAWN_GLOSS} />
      {children}
    </>
  );
}

function Crown() {
  return (
    <g className="crown">
      <Piece shape={SHAPES.crown} paint="gold" />
      <circle cx={50} cy={22} r={2.6} fill="#ff3b6b" {...outline(1.6)} />
      <Gloss d="M38.5 25l1-6" />
    </g>
  );
}

/** The Knight, head and mane, without its base (so it can bow while the base stays put). */
function Knight({ children }: { children: ReactNode }) {
  return (
    <>
      <Piece shape={SHAPES.knight} paint="orange" />
      <path d={MANE} fill="none" {...outline(9.5)} />
      <path d={MANE} fill="none" stroke="#ff4fd8" strokeWidth={4.5} strokeLinecap="round" />
      <Gloss d="M33 30.5q5-9 13.5-11.5" />
      <circle cx={24.5} cy={50} r={1.9} fill={INK} />
      {children}
    </>
  );
}

/** Rok laughs: eyes squeezed shut, big open mouth, tears of joy flying off. */
function RokLaugh() {
  return (
    <Drawing name="laugh">
      <g className="ha">
        <Lines d="M17 27l-6-4M20 18l-3-6M83 27l6-4M80 18l3-6" />
      </g>
      <g className="fig">
        <Rook>
          <path d="M36.5 42.5l7 4-7 4M63.5 42.5l-7 4 7 4" fill="none" {...outline(3.4)} />
          <path d="M39 54h22q0 13-11 13t-11-13z" fill={INK} {...outline(2.6)} />
          <path d="M41.5 54.5h17v3h-17z" fill="#fff" />
          <path d="M44 63.5q6-4.5 12 0q-6 3.6-12 0z" fill="#ff4fd8" />
          <Cheeks y={54} left={35.5} right={64.5} />
        </Rook>
      </g>
      <g className="tl">
        <Drop x={23} y={42} />
      </g>
      <g className="tr">
        <Drop x={77} y={42} />
      </g>
    </Drawing>
  );
}

/** Rok winks and gives a thumbs up. */
function RokNice() {
  return (
    <Drawing name="nice">
      <g className="fig">
        <Rook>
          <path d="M36.5 47q5.5-5.5 11 0" fill="none" {...outline(3.2)} />
          <Eye x={57.5} y={46} cyan />
          <path d="M40 55h20q0 10-10 10t-10-10z" fill={INK} {...outline(2.6)} />
          <path d="M44.5 61.5q5.5-3.5 11 0q-5.5 3.2-11 0z" fill="#ff4fd8" />
          <Cheeks y={55} left={36} right={64} />
        </Rook>
        <g className="hand">
          <Piece shape={SHAPES.glove} paint="glove" />
          <path d="M68.5 55h13M68.5 60h13" fill="none" {...outline(2.4)} />
          <Gloss d="M72 38v6" />
        </g>
      </g>
      <g className="sp">
        <Sparkle x={88} y={22} r={8} />
      </g>
    </Drawing>
  );
}

/** The Pawn bawls: shut eyes, worried brows, streams of tears and drops falling off. */
function PawnCry() {
  const stream = 'M38.5 35.5q-7 3-10.5 14M61.5 35.5q7 3 10.5 14';
  return (
    <Drawing name="cry">
      <g className="fig">
        <Pawn>
          <path d="M38.5 33.5q5-5 10 0M51.5 33.5q5-5 10 0" fill="none" {...outline(3.2)} />
          <path d="M39.5 25.5l7.5-3M60.5 25.5l-7.5-3" fill="none" {...outline(2.8)} />
          <path d="M42.5 44.5q7.5-9 15 0q-7.5 3-15 0z" fill={INK} {...outline(2.4)} />
          <path d={stream} fill="none" {...outline(8)} />
          <path className="st" d={stream} fill="none" stroke="#bdf6ff" strokeWidth={4} strokeLinecap="round" strokeDasharray="6 4" />
        </Pawn>
      </g>
      <g className="dl">
        <Drop x={27} y={60} />
      </g>
      <g className="dr">
        <Drop x={73} y={60} />
      </g>
    </Drawing>
  );
}

/** The Pawn jumps out of its skin: huge eyes, O mouth, shock lines and a drop of sweat. */
function PawnShock() {
  return (
    <Drawing name="shock">
      <g className="burst">
        <Lines d="M25 19l-6-5M22 32h-8M75 19l6-5M78 32h8" />
      </g>
      <g className="fig">
        <Pawn>
          <g className="ey">
            <Eye x={42.5} y={29} r={7.2} pr={2.2} />
          </g>
          <g className="ey">
            <Eye x={57.5} y={29} r={7.2} pr={2.2} />
          </g>
          <ellipse cx={50} cy={41.5} rx={4} ry={4.4} fill={INK} {...outline(2)} />
        </Pawn>
      </g>
      <g className="sw">
        <Drop x={70} y={17} />
      </g>
    </Drawing>
  );
}

/** The King fumes: red in the face, gritted teeth, steam out of his ears. */
function KingAngry() {
  return (
    <Drawing name="angry">
      <g className="s1">
        <Puff x={22} y={38} />
      </g>
      <g className="s2">
        <Puff x={78} y={38} flip />
      </g>
      <g className="fig">
        <Piece shape={SHAPES.king} paint="grape" />
        <circle className="flush" cx={50} cy={42} r={16.2} fill="#ff3b6b" />
        <Gloss d="M30 78.5h6" />
        <Eye x={43} y={44} r={5.6} py={1} pr={3} />
        <Eye x={57} y={44} r={5.6} py={1} pr={3} />
        <path d="M35.5 36.5l11 5M64.5 36.5l-11 5" fill="none" {...outline(4)} />
        <rect x={41} y={50.5} width={18} height={7.5} rx={2.5} fill="#fff" {...outline(2.4)} />
        <path d="M47 50.5v7.5M53 50.5v7.5" {...outline(1.8)} />
        <Crown />
      </g>
    </Drawing>
  );
}

/** The King tips his crown with a happy grin (and a single hair). */
function KingTip() {
  return (
    <Drawing name="tip">
      <g className="fig">
        <Piece shape={SHAPES.king} paint="grape" />
        <Gloss d="M40 29q4-3 9-3.5M30 78.5h6" />
        <path d="M50 24.5q-3.5-5 1.5-7.5" fill="none" {...outline(2.4)} />
        <path d="M38 45q5-5.5 10 0M52 45q5-5.5 10 0" fill="none" {...outline(3.2)} />
        <path d="M42 50.5h16q0 8.5-8 8.5t-8-8.5z" fill={INK} {...outline(2.4)} />
        <path d="M45.5 56q4.5-3 9 0q-4.5 2.4-9 0z" fill="#ff4fd8" />
        <Cheeks y={51} left={36.5} right={63.5} />
        <Crown />
      </g>
      <g className="sp">
        <Sparkle x={84} y={16} r={8} />
      </g>
    </Drawing>
  );
}

/** The Knight bows, eyes closed, under a GG badge. */
function KnightGg() {
  return (
    <Drawing name="gg">
      <g className="kn">
        <Knight>
          <path d="M38.5 37.5q5-5.5 10 0" fill="none" {...outline(3.2)} />
          <path d="M25 56q5 3.5 10 0" fill="none" {...outline(2.6)} />
          <ellipse cx={38} cy={45} rx={3.2} ry={2} fill="#ff4fd8" opacity={0.55} />
        </Knight>
      </g>
      <Piece shape={SHAPES.knightBase} paint="orange" />
      <g className="badge">
        <Piece shape={<rect x={61} y={2} width={37} height={20} rx={8} />} paint="gold" />
        <Letters x={79.5} y={18} size={13} fill={INK}>
          GG
        </Letters>
      </g>
    </Drawing>
  );
}

/** The Knight ponders, looking up at a question mark. */
function KnightThink() {
  return (
    <Drawing name="think">
      <g className="kn">
        <Knight>
          <Eye x={44} y={36} px={-2.2} py={-2.4} pr={3.2} />
          <path d="M37 27.5q5.5-3.5 12-1.5" fill="none" {...outline(2.8)} />
          <path d="M24 56q2.5-2 5 0t5 0" fill="none" {...outline(2.4)} />
        </Knight>
      </g>
      <Piece shape={SHAPES.knightBase} paint="orange" />
      <circle className="d1" cx={17} cy={39.5} r={1.9} fill="#fff" {...outline(2.2)} />
      <circle className="d2" cx={12} cy={31.5} r={2.8} fill="#fff" {...outline(2.2)} />
      <circle cx={19} cy={15} r={11.5} fill="#fff" {...outline(3)} />
      <g className="q">
        <Letters x={19} y={21.5} size={16} fill="#ff4fd8">
          ?
        </Letters>
      </g>
    </Drawing>
  );
}

/** Every animated character, by sticker id (the `rokCrew` pack). */
export const CHARACTERS = {
  rokLaugh: RokLaugh,
  rokNice: RokNice,
  pawnCry: PawnCry,
  pawnShock: PawnShock,
  kingAngry: KingAngry,
  kingTip: KingTip,
  knightGg: KnightGg,
  knightThink: KnightThink,
} satisfies Partial<Record<StickerId, ComponentType>>;
