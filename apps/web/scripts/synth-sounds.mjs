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
  tick() {
    const out = buffer(0.05);
    chirp(out, 0, { from: 2400, to: 1800, length: 0.03, gain: 0.6 });
    return normalize(out, 0.45);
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
};

mkdirSync(outDir, { recursive: true });
for (const [name, make] of Object.entries(sounds)) writeFileSync(join(outDir, `${name}.wav`), wav(make()));
console.log(`Wrote ${Object.keys(sounds).length} sounds to ${outDir}`);
