import type { CaptureTier } from '../boardFx';

/**
 * Capture blasts and the promotion sparkle, drawn as a few plain elements in one fixed layer over the
 * page and animated with the Web Animations API (transform and opacity only, so they stay on the
 * compositor). Nothing here takes pointer events or changes layout. Loaded lazily by `useBoardFx`.
 */

export interface BlastOptions {
  /** Small: a compact version that stays around the square, without the beam, debris or shake. */
  small: boolean;
  /** Atomic: one big blast covering the square and its neighbours. */
  atomic?: boolean;
  /** Shaken by the heavy hits: the board. */
  shake?: Element | null;
}

const STAR = '#ffe14d';
const ORANGE = '#ff7a1a';
const RED = '#ff3b6b';
const PINK = '#ff4fd8';
const CYAN = '#3ce0ff';
const WHITE = '#ffffff';
const INK = '#0b0520';
const SMOKE = '#d9cff5';
const DEBRIS = '#2a1a55';

let layer: HTMLDivElement | null = null;

function overlay(): HTMLDivElement {
  if (layer?.isConnected) return layer;
  layer = document.createElement('div');
  layer.setAttribute('aria-hidden', 'true');
  layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:62;overflow:hidden;contain:strict';
  document.body.append(layer);
  return layer;
}

/** A burst in progress: its elements share one group at the square's center and leave together. */
class Burst {
  readonly group: HTMLDivElement;
  private readonly running: Animation[] = [];

  constructor(x: number, y: number) {
    this.group = document.createElement('div');
    this.group.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:0;height:0`;
    overlay().append(this.group);
  }

  /** A `w` by `h` element centered on the burst (`css` adds its look), playing `frames`. */
  add(w: number, h: number, css: string, frames: Keyframe[], timing: { ms: number; delay?: number; easing?: string }): HTMLDivElement {
    const el = document.createElement('div');
    el.style.cssText = `position:absolute;left:${-w / 2}px;top:${-h / 2}px;width:${w}px;height:${h}px;opacity:0;${css}`;
    this.group.append(el);
    this.running.push(
      el.animate(frames, {
        duration: timing.ms,
        delay: timing.delay ?? 0,
        easing: timing.easing ?? 'cubic-bezier(0.2, 0.7, 0.3, 1)',
        fill: 'both',
      }),
    );
    return el;
  }

  done(): void {
    Promise.all(this.running.map((a) => a.finished))
      .catch(() => undefined)
      .finally(() => this.group.remove());
  }
}

/** A comic "kaboom" star with `points` spikes, its dips at `inner` of the radius, as a CSS clip-path. */
function starShape(points: number, inner: number): string {
  const corners = Array.from({ length: points * 2 }, (_, i) => {
    const r = i % 2 === 0 ? 50 : 50 * inner;
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    return `${(50 + r * Math.cos(a)).toFixed(1)}% ${(50 + r * Math.sin(a)).toFixed(1)}%`;
  });
  return `polygon(${corners.join(',')})`;
}

const KABOOM = starShape(10, 0.6);

/** The bang itself: a cartoon star, ink behind color like every Arcade outline, popping out and shrinking away. */
function flash(b: Burst, size: number, ms: number, color: string, delay = 0) {
  const turn = Math.random() * 36;
  const frames: Keyframe[] = [
    { transform: `rotate(${turn}deg) scale(0.2)`, opacity: 1 },
    { transform: `rotate(${turn + 6}deg) scale(1.08)`, opacity: 1, offset: 0.3 },
    { transform: `rotate(${turn + 10}deg) scale(0.92)`, opacity: 1, offset: 0.6 },
    { transform: `rotate(${turn + 16}deg) scale(0.35)`, opacity: 0 },
  ];
  b.add(size * 1.12, size * 1.12, `clip-path:${KABOOM};background:${INK}`, frames, { ms, delay });
  b.add(size, size, `clip-path:${KABOOM};background:radial-gradient(circle, ${WHITE} 0 20%, ${STAR} 38%, ${color} 72%)`, frames, {
    ms,
    delay,
  });
}

function ring(b: Burst, size: number, ms: number, color: string, width: number, delay = 0) {
  b.add(
    size,
    size,
    `border-radius:50%;border:${width}px solid ${color};box-shadow:0 0 0 1.5px ${INK}, inset 0 0 0 1.5px ${INK}`,
    [
      { transform: 'scale(0.15)', opacity: 1 },
      { transform: 'scale(0.8)', opacity: 1, offset: 0.55 },
      { transform: 'scale(1)', opacity: 0 },
    ],
    { ms, delay, easing: 'cubic-bezier(0.1, 0.6, 0.3, 1)' },
  );
}

/** Evenly spread directions with a little jitter, so no two bursts look the same. */
function directions(n: number): number[] {
  const start = Math.random() * Math.PI * 2;
  return Array.from({ length: n }, (_, i) => start + (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.6);
}

/** Round cartoon clouds rolling out from the bang. */
function smoke(b: Burst, n: number, size: number, dist: number, ms: number, delay = 0) {
  for (const a of directions(n)) {
    const d = dist * (0.7 + Math.random() * 0.5);
    const x = Math.cos(a) * d;
    // Smoke drifts up a little as it spreads.
    const y = Math.sin(a) * d - dist * 0.25;
    const s = size * (0.8 + Math.random() * 0.4);
    b.add(
      s,
      s,
      `border-radius:50%;background:radial-gradient(circle at 35% 30%, ${WHITE} 0 30%, ${SMOKE} 75%);box-shadow:0 0 0 2px rgb(11 5 32 / 0.6)`,
      [
        { transform: 'translate(0, 0) scale(0.3)', opacity: 1 },
        { transform: `translate(${x * 0.7}px, ${y * 0.7}px) scale(1)`, opacity: 1, offset: 0.45 },
        { transform: `translate(${x}px, ${y}px) scale(0.6)`, opacity: 0 },
      ],
      { ms: ms * (0.85 + Math.random() * 0.3), delay },
    );
  }
}

function sparks(b: Burst, n: number, length: number, dist: number, ms: number, colors: readonly string[], delay = 0) {
  const width = Math.max(3, length / 3.2);
  directions(n).forEach((a, i) => {
    const deg = (a * 180) / Math.PI;
    const d = dist * (0.75 + Math.random() * 0.4);
    b.add(
      width,
      length,
      `border-radius:${width}px;background:${colors[i % colors.length]};box-shadow:0 0 0 1.5px ${INK}`,
      [
        { transform: `rotate(${deg}deg) translateY(${-length * 0.4}px) scaleY(1)`, opacity: 1 },
        { transform: `rotate(${deg}deg) translateY(${-d * 0.8}px) scaleY(0.8)`, opacity: 1, offset: 0.6 },
        { transform: `rotate(${deg}deg) translateY(${-d}px) scaleY(0.3)`, opacity: 0 },
      ],
      { ms: ms * (0.85 + Math.random() * 0.3), delay },
    );
  });
}

/** Chunks thrown up and out that fall back down, turning. */
function debris(b: Burst, n: number, size: number, dist: number, ms: number, delay = 0) {
  for (const a of directions(n)) {
    const d = dist * (0.6 + Math.random() * 0.5);
    const x = Math.cos(a) * d;
    const y = Math.sin(a) * d * 0.6;
    const spin = (Math.random() - 0.5) * 540;
    const s = size * (0.6 + Math.random() * 0.6);
    b.add(
      s,
      s,
      `border-radius:${s / 4}px;background:${DEBRIS};border:1px solid ${STAR}`,
      [
        { transform: 'translate(0, 0) rotate(0deg)', opacity: 1 },
        { transform: `translate(${x * 0.6}px, ${y * 0.6 - dist * 0.55}px) rotate(${spin / 2}deg)`, opacity: 1, offset: 0.45 },
        { transform: `translate(${x}px, ${y + dist * 0.35}px) rotate(${spin}deg)`, opacity: 0 },
      ],
      { ms, delay, easing: 'linear' },
    );
  }
}

/** A dark burn mark left on the square for a moment. */
function scorch(b: Burst, size: number, ms: number, delay = 0) {
  b.add(
    size,
    size,
    'border-radius:50%;background:radial-gradient(circle, rgb(11 5 32 / 0.55) 0 30%, transparent 68%)',
    [
      { opacity: 0, transform: 'scale(0.6)' },
      { opacity: 1, transform: 'scale(1)', offset: 0.2 },
      { opacity: 0, transform: 'scale(1.05)' },
    ],
    { ms, delay },
  );
}

/** The orbital strike: a target ring locks on, then a beam slams down from the top of the screen. */
function beam(b: Burst, s: number, y: number) {
  b.add(
    s * 2.6,
    s * 2.6,
    `border-radius:50%;border:2px dashed ${CYAN}`,
    [
      { transform: 'scale(1) rotate(0deg)', opacity: 0 },
      { transform: 'scale(0.75) rotate(60deg)', opacity: 1, offset: 0.4 },
      { transform: 'scale(0.4) rotate(120deg)', opacity: 0 },
    ],
    { ms: 260, easing: 'ease-in' },
  );
  const height = y + s;
  const width = s * 0.8;
  const el = b.add(
    width,
    height,
    `transform-origin:50% 0;background:linear-gradient(to right, ${CYAN} 0 22%, ${WHITE} 40% 60%, ${CYAN} 78%);border-radius:${width / 2}px;box-shadow:0 0 0 2px ${INK}`,
    [
      { transform: 'scaleX(0.2) scaleY(0)', opacity: 0.6 },
      { transform: 'scaleX(1) scaleY(1)', opacity: 1, offset: 0.35 },
      { transform: 'scaleX(1.2) scaleY(1)', opacity: 0.9, offset: 0.6 },
      { transform: 'scaleX(0) scaleY(1)', opacity: 0 },
    ],
    { ms: 340, delay: 90, easing: 'ease-out' },
  );
  // Its bottom end sits on the square's center.
  el.style.top = `${-height + s * 0.3}px`;
}

function shake(target: Element | null | undefined, amp: number, ms: number, delay = 0) {
  if (!target) return;
  const a = Math.round(amp * 10) / 10;
  target.animate(
    [
      { transform: 'translate(0, 0)' },
      { transform: `translate(${a}px, ${-a / 2}px)` },
      { transform: `translate(${-a}px, ${a / 2}px)` },
      { transform: `translate(${a * 0.6}px, ${a * 0.3}px)` },
      { transform: `translate(${-a * 0.4}px, ${-a * 0.2}px)` },
      { transform: `translate(${a * 0.2}px, 0)` },
      { transform: 'translate(0, 0)' },
    ],
    { duration: ms, delay, easing: 'linear' },
  );
}

/** Squares smaller than this (px) always get the small version: a big blast would swamp a mini board. */
const MIN_BIG_SQUARE = 24;

/** Plays one capture on `square` (its rect in the viewport), sized by `tier`. Big ones end within 1 s, a pawn's in about 300 ms. */
export function playBlast(square: DOMRect, tier: CaptureTier, options: BlastOptions): void {
  const s = Math.max(square.width, 8);
  const x = square.left + square.width / 2;
  const y = square.top + square.height / 2;
  const b = new Burst(x, y);
  const small = options.small || s < MIN_BIG_SQUARE;

  // Drawn back to front: the bang goes last so it sits on top of the particles it throws.
  if (small) {
    const k = { puff: 0.9, blast: 1.15, crash: 1.35, orbital: 1.6 }[tier] * (options.atomic ? 1.6 : 1);
    sparks(b, tier === 'puff' ? 3 : 5, s * 0.18, s * 0.5 * k, 280, [STAR, ORANGE]);
    if (tier === 'orbital') ring(b, s * k * 1.7, 380, CYAN, 2, 40);
    if (tier !== 'puff' || options.atomic) ring(b, s * k * 1.3, 320, WHITE, 2);
    flash(b, s * k, 260, tier === 'orbital' ? CYAN : tier === 'puff' ? STAR : ORANGE);
    b.done();
    return;
  }

  if (options.atomic) {
    // Three squares across: the square and every neighbour go up together.
    if (tier === 'orbital') beam(b, s, y);
    scorch(b, s * 3, 700);
    smoke(b, 8, s * 0.85, s * 1.4, 640, 60);
    debris(b, 6, s * 0.22, s * 1.5, 640);
    sparks(b, 10, s * 0.34, s * 1.9, 460, [STAR, ORANGE, RED, WHITE]);
    ring(b, s * 3.2, 460, STAR, 3, 70);
    ring(b, s * 4.4, 520, WHITE, 4);
    flash(b, s * 3.6, 380, ORANGE);
    flash(b, s * 2.4, 460, RED, 40);
    shake(options.shake, Math.min(7, s * 0.1), 300);
    b.done();
    return;
  }

  switch (tier) {
    case 'puff':
      smoke(b, 5, s * 0.45, s * 0.45, 300);
      sparks(b, 4, s * 0.16, s * 0.6, 220, [STAR, ORANGE]);
      flash(b, s * 1.1, 220, STAR);
      break;
    case 'blast':
      smoke(b, 5, s * 0.6, s * 0.75, 460);
      sparks(b, 7, s * 0.22, s * 1, 360, [STAR, ORANGE, PINK]);
      ring(b, s * 1.9, 380, WHITE, 3);
      flash(b, s * 1.6, 300, ORANGE);
      break;
    case 'crash':
      scorch(b, s * 1.6, 650);
      smoke(b, 5, s * 0.65, s * 0.9, 600, 40);
      debris(b, 5, s * 0.18, s * 1, 600);
      sparks(b, 8, s * 0.26, s * 1.2, 420, [STAR, ORANGE, RED]);
      ring(b, s * 2.6, 450, WHITE, 3);
      flash(b, s * 2, 340, ORANGE);
      flash(b, s * 1.3, 420, RED, 30);
      shake(options.shake, Math.min(4, s * 0.06), 220);
      break;
    case 'orbital':
      beam(b, s, y);
      // The impact is built when the beam lands, about 220 ms in, so the work is split over two frames.
      setTimeout(() => {
        scorch(b, s * 2, 600);
        smoke(b, 6, s * 0.75, s * 1.1, 560, 40);
        debris(b, 6, s * 0.2, s * 1.3, 600);
        sparks(b, 10, s * 0.3, s * 1.6, 480, [WHITE, CYAN, STAR, PINK]);
        ring(b, s * 4.4, 600, CYAN, 3, 60);
        ring(b, s * 3.2, 520, WHITE, 4);
        flash(b, s * 2.6, 380, CYAN);
        flash(b, s * 1.6, 420, STAR, 20);
        shake(options.shake, Math.min(7, s * 0.1), 300);
        b.done();
      }, 220);
      return;
  }
  b.done();
}

/** A promoted piece landing: a star ring and a few twinkles. */
export function playSparkle(square: DOMRect, small: boolean): void {
  const s = Math.max(square.width, 8);
  const b = new Burst(square.left + square.width / 2, square.top + square.height / 2);
  const k = small || s < MIN_BIG_SQUARE ? 0.65 : 1;
  flash(b, s * 1.3 * k, 300, STAR);
  ring(b, s * 1.8 * k, 420, STAR, 3);
  for (const a of directions(small ? 4 : 7)) {
    const d = s * (0.6 + Math.random() * 0.35) * k;
    const size = s * 0.16 * k;
    // Diamonds read as little stars.
    b.add(
      size,
      size,
      `background:${Math.random() < 0.5 ? STAR : WHITE};border-radius:2px`,
      [
        { transform: 'translate(0, 0) rotate(45deg) scale(0.4)', opacity: 1 },
        { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d}px) rotate(45deg) scale(1)`, opacity: 1, offset: 0.6 },
        { transform: `translate(${Math.cos(a) * d * 1.1}px, ${Math.sin(a) * d * 1.1}px) rotate(45deg) scale(0.2)`, opacity: 0 },
      ],
      { ms: 460 },
    );
  }
  b.done();
}
