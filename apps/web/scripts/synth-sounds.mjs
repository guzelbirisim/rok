// Synthesizes the app's short sound effects into src/assets/sounds as 16-bit mono WAVs.
// Everything is generated from math (no samples), so the output is ours to release as CC0.
// Run with `node scripts/synth-sounds.mjs` and commit the WAVs; the app never runs this.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = 22050;
const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'assets', 'sounds');

/** Deterministic noise so re-running the script gives byte-identical files. */
function mulberry32(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const buffer = (seconds) => new Float32Array(Math.ceil(seconds * RATE));

/** A wooden knock: two damped partials plus a short filtered noise transient. */
function knock(out, at, { pitch = 190, bright = 1, gain = 1, seed = 1 }) {
  const rand = mulberry32(seed);
  const start = Math.floor(at * RATE);
  let low = 0;
  for (let i = 0; start + i < out.length && i < RATE * 0.14; i++) {
    const t = i / RATE;
    const body =
      Math.sin(2 * Math.PI * pitch * t) * Math.exp(-t / 0.028) + 0.55 * Math.sin(2 * Math.PI * pitch * 2.37 * t) * Math.exp(-t / 0.014);
    low += 0.35 * (rand() * 2 - 1 - low);
    const click = low * Math.exp(-t / (0.004 * bright)) * 1.4;
    out[start + i] += gain * (body * 0.8 + click);
  }
}

/** A soft bell tone with a quick attack and exponential tail. */
function bell(out, at, { freq, length = 0.4, gain = 0.5, decay = 0.18 }) {
  const start = Math.floor(at * RATE);
  for (let i = 0; start + i < out.length && i < RATE * length; i++) {
    const t = i / RATE;
    const attack = Math.min(1, t / 0.006);
    const env = attack * Math.exp(-t / decay);
    const tone =
      Math.sin(2 * Math.PI * freq * t) + 0.3 * Math.sin(2 * Math.PI * freq * 2 * t) + 0.12 * Math.sin(2 * Math.PI * freq * 3.01 * t);
    out[start + i] += gain * env * tone;
  }
}

/** A short pitch sweep, used for UI pops. */
function chirp(out, at, { from, to, length, gain = 0.5 }) {
  const start = Math.floor(at * RATE);
  let phase = 0;
  for (let i = 0; start + i < out.length && i < RATE * length; i++) {
    const t = i / RATE;
    const freq = from + (to - from) * (t / length);
    phase += (2 * Math.PI * freq) / RATE;
    const env = Math.min(1, t / 0.003) * Math.exp(-t / (length / 3));
    out[start + i] += gain * env * Math.sin(phase);
  }
}

/** Filtered noise whose low-pass closes from `open` to `close` (0 to 1) as it decays: dust, fire, rumble. */
function noise(out, at, { length, open = 0.5, close = 0.02, decay = 0.08, attack = 0.002, gain = 1, seed = 1 }) {
  const rand = mulberry32(seed);
  const start = Math.floor(at * RATE);
  let low = 0;
  for (let i = 0; start + i < out.length && i < RATE * length; i++) {
    const t = i / RATE;
    low += (open + (close - open) * (t / length)) * (rand() * 2 - 1 - low);
    out[start + i] += gain * low * Math.min(1, t / attack) * Math.exp(-t / decay);
  }
}

/** A low sine that drops in pitch as it fades: the body of a bang. */
function thump(out, at, { from, to, length, decay = 0.08, gain = 1 }) {
  const start = Math.floor(at * RATE);
  let phase = 0;
  for (let i = 0; start + i < out.length && i < RATE * length; i++) {
    const t = i / RATE;
    phase += (2 * Math.PI * (to + (from - to) * Math.exp(-t / (length / 4)))) / RATE;
    out[start + i] += gain * Math.min(1, t / 0.002) * Math.exp(-t / decay) * Math.sin(phase);
  }
}

function normalize(samples, peak) {
  let max = 0;
  for (const s of samples) max = Math.max(max, Math.abs(s));
  const k = max > 0 ? peak / max : 0;
  for (let i = 0; i < samples.length; i++) samples[i] *= k;
  // A few samples of fade-out avoid a click at the very end.
  const fade = Math.min(64, samples.length);
  for (let i = 0; i < fade; i++) samples[samples.length - 1 - i] *= i / fade;
  return samples;
}

function wav(samples) {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), i * 2);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

const sounds = {
  move() {
    const out = buffer(0.14);
    knock(out, 0, { pitch: 190, seed: 1 });
    return normalize(out, 0.8);
  },
  capture() {
    const out = buffer(0.2);
    knock(out, 0, { pitch: 240, bright: 1.6, seed: 2 });
    knock(out, 0.035, { pitch: 300, gain: 0.7, seed: 3 });
    return normalize(out, 0.9);
  },
  check() {
    const out = buffer(0.42);
    knock(out, 0, { pitch: 210, seed: 4 });
    bell(out, 0.02, { freq: 1046.5, length: 0.4, gain: 0.35, decay: 0.12 });
    bell(out, 0.02, { freq: 1568, length: 0.4, gain: 0.2, decay: 0.1 });
    return normalize(out, 0.85);
  },
  castle() {
    const out = buffer(0.24);
    knock(out, 0, { pitch: 180, seed: 5 });
    knock(out, 0.09, { pitch: 205, gain: 0.85, seed: 6 });
    return normalize(out, 0.8);
  },
  notify() {
    const out = buffer(0.55);
    bell(out, 0, { freq: 1318.5, length: 0.3, gain: 0.5, decay: 0.12 });
    bell(out, 0.11, { freq: 1760, length: 0.44, gain: 0.5, decay: 0.16 });
    return normalize(out, 0.7);
  },
  win() {
    const out = buffer(1.0);
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      bell(out, i * 0.09, { freq, length: i === notes.length - 1 ? 0.7 : 0.3, gain: 0.5, decay: i === notes.length - 1 ? 0.3 : 0.12 });
    });
    bell(out, 0.27, { freq: 1318.5, length: 0.7, gain: 0.25, decay: 0.3 });
    return normalize(out, 0.75);
  },
  lose() {
    const out = buffer(0.9);
    [392, 311.13, 261.63].forEach((freq, i) => {
      bell(out, i * 0.16, { freq, length: i === 2 ? 0.6 : 0.3, gain: 0.5, decay: i === 2 ? 0.25 : 0.14 });
    });
    return normalize(out, 0.6);
  },
  // The last seconds of a Chaos move timer or draft: a small wood block, one per second.
  tick() {
    const out = buffer(0.09);
    knock(out, 0, { pitch: 900, bright: 0.3, gain: 0.8, seed: 71 });
    return normalize(out, 0.5);
  },
  click() {
    const out = buffer(0.06);
    chirp(out, 0, { from: 520, to: 980, length: 0.05, gain: 0.6 });
    return normalize(out, 0.4);
  },
  // Daily quest: one chime per star; the app raises the playback rate for each next star.
  star() {
    const out = buffer(0.36);
    chirp(out, 0, { from: 1200, to: 1760, length: 0.04, gain: 0.25 });
    bell(out, 0.02, { freq: 1760, length: 0.34, gain: 0.5, decay: 0.1 });
    bell(out, 0.02, { freq: 2637, length: 0.3, gain: 0.18, decay: 0.07 });
    return normalize(out, 0.5);
  },
  // Streak +1: a soft whoosh up, then a few crackles like a flame catching.
  streak() {
    const out = buffer(0.5);
    const rand = mulberry32(7);
    let low = 0;
    for (let i = 0; i < RATE * 0.32; i++) {
      const t = i / RATE;
      // The low-pass opens as the whoosh rises.
      low += (0.02 + 0.25 * (t / 0.32)) * (rand() * 2 - 1 - low);
      out[i] += 0.9 * low * Math.sin(Math.PI * (t / 0.32));
    }
    for (const at of [0.18, 0.24, 0.29, 0.35, 0.4]) {
      knock(out, at, { pitch: 900 + rand() * 600, bright: 0.4, gain: 0.25, seed: Math.floor(at * 100) });
    }
    chirp(out, 0.05, { from: 300, to: 700, length: 0.25, gain: 0.2 });
    return normalize(out, 0.45);
  },
  // A blunder in review: a short low wobble. Never played during a live game.
  oops() {
    const out = buffer(0.38);
    let phase = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / RATE;
      const freq = 260 - 110 * (t / 0.38) + 14 * Math.sin(2 * Math.PI * 11 * t);
      phase += (2 * Math.PI * freq) / RATE;
      const env = Math.min(1, t / 0.01) * Math.exp(-t / 0.16);
      out[i] += env * (Math.sin(phase) + 0.25 * Math.sin(2 * phase));
    }
    return normalize(out, 0.45);
  },
  // Captures by what was taken: a pawn pops like a little TNT puff, a knight or bishop goes bang,
  // a rook lands a heavy hit, a queen gets a zap from the sky and a deep boom.
  puff() {
    const out = buffer(0.22);
    knock(out, 0, { pitch: 260, bright: 1.4, gain: 0.6, seed: 11 });
    noise(out, 0.005, { length: 0.2, open: 0.45, close: 0.03, decay: 0.05, gain: 1.3, seed: 12 });
    thump(out, 0, { from: 220, to: 110, length: 0.12, decay: 0.035, gain: 0.5 });
    return normalize(out, 0.85);
  },
  blast() {
    const out = buffer(0.4);
    knock(out, 0, { pitch: 230, bright: 1.6, gain: 0.5, seed: 13 });
    noise(out, 0.004, { length: 0.38, open: 0.6, close: 0.015, decay: 0.09, gain: 1.6, seed: 14 });
    thump(out, 0, { from: 160, to: 55, length: 0.3, decay: 0.07, gain: 0.9 });
    return normalize(out, 0.9);
  },
  crash() {
    const out = buffer(0.55);
    knock(out, 0, { pitch: 170, bright: 2, gain: 0.7, seed: 15 });
    thump(out, 0, { from: 120, to: 38, length: 0.5, decay: 0.12, gain: 1.2 });
    noise(out, 0.003, { length: 0.5, open: 0.5, close: 0.01, decay: 0.13, gain: 1.4, seed: 16 });
    // Debris falling back down.
    for (const at of [0.12, 0.17, 0.23, 0.3])
      knock(out, at, { pitch: 500 + at * 900, bright: 0.5, gain: 0.18, seed: Math.floor(at * 100) + 20 });
    return normalize(out, 0.92);
  },
  orbital() {
    const out = buffer(0.8);
    // The beam: a bright zap sweeping down from the sky.
    chirp(out, 0, { from: 2600, to: 700, length: 0.16, gain: 0.35 });
    chirp(out, 0.01, { from: 3900, to: 1050, length: 0.14, gain: 0.15 });
    thump(out, 0.13, { from: 140, to: 32, length: 0.65, decay: 0.2, gain: 1.3 });
    noise(out, 0.13, { length: 0.66, open: 0.7, close: 0.008, decay: 0.16, gain: 1.6, seed: 17 });
    knock(out, 0.13, { pitch: 150, bright: 2.2, gain: 0.8, seed: 18 });
    return normalize(out, 0.95);
  },
  // A promoted piece landing: a soft whoosh up and two sweet chimes.
  promote() {
    const out = buffer(0.42);
    chirp(out, 0, { from: 500, to: 1300, length: 0.12, gain: 0.2 });
    knock(out, 0.1, { pitch: 230, gain: 0.5, seed: 19 });
    bell(out, 0.1, { freq: 1318.5, length: 0.3, gain: 0.4, decay: 0.09 });
    bell(out, 0.17, { freq: 1975.5, length: 0.25, gain: 0.3, decay: 0.08 });
    return normalize(out, 0.6);
  },
  // Your turn: a wooden double knock, higher than a move, like knuckles on a door.
  yourTurn() {
    const out = buffer(0.32);
    knock(out, 0, { pitch: 340, bright: 0.8, gain: 1, seed: 31 });
    knock(out, 0.13, { pitch: 340, bright: 0.8, gain: 0.85, seed: 32 });
    return normalize(out, 0.8);
  },
  // A game you sit in starts: a soft whoosh up under a quick rising chord.
  gameStart() {
    const out = buffer(0.8);
    chirp(out, 0, { from: 300, to: 900, length: 0.22, gain: 0.18 });
    [523.25, 783.99, 1046.5].forEach((freq, i) => {
      bell(out, 0.08 + i * 0.07, { freq, length: i === 2 ? 0.6 : 0.3, gain: 0.45, decay: i === 2 ? 0.22 : 0.1 });
    });
    return normalize(out, 0.7);
  },
  // Your clock under ten seconds: two quick high beeps.
  lowTime() {
    const out = buffer(0.3);
    bell(out, 0, { freq: 1760, length: 0.1, gain: 0.5, decay: 0.035 });
    bell(out, 0.13, { freq: 1760, length: 0.14, gain: 0.5, decay: 0.045 });
    return normalize(out, 0.55);
  },
  // Someone takes a seat at your table: a pop going up. `left` is its mirror, going down.
  joined() {
    const out = buffer(0.3);
    chirp(out, 0, { from: 420, to: 980, length: 0.09, gain: 0.5 });
    bell(out, 0.07, { freq: 1318.5, length: 0.22, gain: 0.3, decay: 0.07 });
    return normalize(out, 0.55);
  },
  left() {
    const out = buffer(0.24);
    chirp(out, 0, { from: 760, to: 300, length: 0.16, gain: 0.5 });
    return normalize(out, 0.5);
  },
  // Someone else's reaction: a soft bubble pop.
  reaction() {
    const out = buffer(0.08);
    chirp(out, 0, { from: 320, to: 1150, length: 0.06, gain: 0.6 });
    return normalize(out, 0.45);
  },
};

mkdirSync(outDir, { recursive: true });
for (const [name, make] of Object.entries(sounds)) writeFileSync(join(outDir, `${name}.wav`), wav(make()));
console.log(`Wrote ${Object.keys(sounds).length} sounds to ${outDir}`);
