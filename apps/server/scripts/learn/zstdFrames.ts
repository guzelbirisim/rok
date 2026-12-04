/**
 * Streams the lines of a pzstd-compressed Lichess export (puzzle DB, monthly games) without holding the file.
 *
 * pzstd writes every zstd frame behind an 8+4 byte skippable frame (magic 0x184D2A50, length 4, then the next
 * frame's size as uint32 LE). Node's experimental zstd decoder rejects that header ("Unknown frame descriptor"),
 * so we read each size ourselves and hand exactly one real frame at a time to `zstdDecompressSync`.
 * Plain zstd frames without a skippable header are not supported: Lichess files always have them.
 */
import zlib from 'node:zlib';

const SKIPPABLE_MAGIC = 0x184d2a50;

/** Raw zstd frames from a pzstd byte stream. Throws on anything that isn't a pzstd skippable header. */
export async function* zstdFrames(source: AsyncIterable<Uint8Array>): AsyncGenerator<Buffer> {
  let buf = Buffer.alloc(0);
  let need: number | null = null;
  for await (const chunk of source) {
    buf = buf.length === 0 ? Buffer.from(chunk) : Buffer.concat([buf, chunk]);
    for (;;) {
      if (need === null) {
        if (buf.length < 12) break;
        const magic = buf.readUInt32LE(0);
        if (magic !== SKIPPABLE_MAGIC || buf.readUInt32LE(4) !== 4) {
          throw new Error(`Expected a pzstd skippable frame, got magic 0x${magic.toString(16)}`);
        }
        need = buf.readUInt32LE(8);
        buf = buf.subarray(12);
      }
      if (buf.length < need) break;
      yield buf.subarray(0, need);
      buf = buf.subarray(need);
      need = null;
    }
  }
  if (need !== null || buf.length > 0) throw new Error('The stream ended in the middle of a frame');
}

/**
 * Decompressed text lines from a pzstd byte stream. A line split across two frames is joined.
 * Stop iterating early to stop reading (a `fetch` body is cancelled with it).
 */
export async function* zstdLines(source: AsyncIterable<Uint8Array>): AsyncGenerator<string> {
  let rest = '';
  for await (const frame of zstdFrames(source)) {
    const text = rest + zlib.zstdDecompressSync(frame).toString('utf8');
    const lines = text.split('\n');
    rest = lines.pop() ?? '';
    for (const line of lines) yield line.endsWith('\r') ? line.slice(0, -1) : line;
  }
  if (rest) yield rest;
}

/** Builds a pzstd-style buffer from text chunks, one frame each (tests). */
export function pzstdFixture(chunks: readonly string[]): Buffer {
  return Buffer.concat(
    chunks.flatMap((text) => {
      const frame = zlib.zstdCompressSync(Buffer.from(text, 'utf8'));
      const header = Buffer.alloc(12);
      header.writeUInt32LE(SKIPPABLE_MAGIC, 0);
      header.writeUInt32LE(4, 4);
      header.writeUInt32LE(frame.length, 8);
      return [header, frame];
    }),
  );
}
