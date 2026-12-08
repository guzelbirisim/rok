import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const dir = fileURLToPath(new URL('.', import.meta.url));
const files = readdirSync(dir).filter((f) => f.endsWith('.wav'));

// Browsers refuse a WAV whose chunks don't line up ("no supported source"), and then the app is silent.
describe('sound files', () => {
  it('has sounds to check', () => expect(files.length).toBeGreaterThan(0));

  it.each(files)('%s is a valid 16-bit PCM WAV', (file) => {
    const buf = readFileSync(join(dir, file));
    expect(buf.toString('ascii', 0, 4)).toBe('RIFF');
    expect(buf.readUInt32LE(4)).toBe(buf.length - 8);
    expect(buf.toString('ascii', 8, 12)).toBe('WAVE');
    expect(buf.toString('ascii', 12, 16)).toBe('fmt ');
    expect(buf.readUInt32LE(16)).toBe(16);
    expect(buf.readUInt16LE(20)).toBe(1);
    const channels = buf.readUInt16LE(22);
    const rate = buf.readUInt32LE(24);
    const bits = buf.readUInt16LE(34);
    expect(bits).toBe(16);
    expect(buf.readUInt16LE(32)).toBe((channels * bits) / 8);
    expect(buf.readUInt32LE(28)).toBe((rate * channels * bits) / 8);
    expect(buf.toString('ascii', 36, 40)).toBe('data');
    const size = buf.readUInt32LE(40);
    expect(size).toBeGreaterThan(0);
    expect(44 + size).toBe(buf.length);
  });
});
