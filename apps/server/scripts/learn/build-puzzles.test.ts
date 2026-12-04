import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { BucketSelector, type PuzzleRow, parsePuzzleRow, replays, toLibraryFile } from './build-puzzles';
import { pzstdFixture, zstdFrames, zstdLines } from './zstdFrames';

/** Feeds a buffer in small uneven chunks, like a network body. */
function chunked(buf: Buffer, size = 7): AsyncIterable<Uint8Array> {
  const parts: Buffer[] = [];
  for (let i = 0; i < buf.length; i += size) parts.push(buf.subarray(i, i + size));
  return Readable.from(parts);
}

async function collect<T>(it: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const x of it) out.push(x);
  return out;
}

describe('pzstd frames', () => {
  it('splits skippable-framed zstd and joins lines across frames', async () => {
    const file = pzstdFixture(['PuzzleId,FEN\r\na,1\nb,', '2\nc,3\n']);
    expect(await collect(zstdFrames(chunked(file)))).toHaveLength(2);
    expect(await collect(zstdLines(chunked(file)))).toEqual(['PuzzleId,FEN', 'a,1', 'b,2', 'c,3']);
  });

  it('rejects a plain zstd stream and a cut-off file', async () => {
    const file = pzstdFixture([Array.from({ length: 50 }, (_, i) => `line ${i}`).join('\n')]);
    await expect(collect(zstdFrames(chunked(file.subarray(12))))).rejects.toThrow('skippable frame');
    await expect(collect(zstdFrames(chunked(file.subarray(0, file.length - 3))))).rejects.toThrow('middle of a frame');
  });

  it('stops reading when the consumer stops', async () => {
    const file = pzstdFixture(['a\nb\n', 'c\n', 'd\n']);
    let pulled = 0;
    async function* source() {
      for (const part of [file.subarray(0, 40), file.subarray(40)]) {
        pulled++;
        yield part;
      }
    }
    for await (const line of zstdLines(source())) if (line === 'a') break;
    expect(pulled).toBe(1);
  });
});

const FEN = 'r3k3/7p/8/3N4/8/8/8/4K3 b - - 0 1';
const row = (id: string, rating: number, popularity: number, plays: number, themes = 'fork', moves = 'h7h6 d5c7 e8d7 c7a8') =>
  `${id},${FEN},${moves},${rating},75,${popularity},${plays},${themes} short,https://lichess.org/x,`;

describe('puzzle selection', () => {
  it('parses rows and keeps only library themes', () => {
    expect(parsePuzzleRow('PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags')).toBeNull();
    expect(parsePuzzleRow(row('a', 500, 90, 2000, 'crushing'))).toBeNull();
    expect(parsePuzzleRow(row('a', 500, 90, 2000, 'fork pin'))).toMatchObject({ id: 'a', rating: 500, themes: ['fork', 'pin'] });
  });

  it('keeps the most popular, then most played, then lowest id per theme and band', () => {
    const selector = new BucketSelector(2);
    const lines = [
      row('a', 510, 90, 2000),
      row('b', 520, 95, 2000),
      row('c', 530, 95, 3000),
      row('d', 540, 95, 3000),
      row('low', 560, 80, 9000), // popularity under 85
      row('few', 560, 99, 500), // under 1,000 plays
      row('old', 350, 99, 9000), // under 400
      row('p', 590, 99, 9000, 'fork pin'), // in two buckets, stored once
      row('q', 650, 90, 2000, 'pin'),
    ];
    for (const l of lines) selector.add(parsePuzzleRow(l)!);
    const { rows, dropped } = selector.result();
    // fork 500 band: p (99), then c and d tie on 95/3000 so c wins on id. pin 500: p. pin 600: q.
    expect(rows.map((r) => r.id)).toEqual(['c', 'p', 'q']);
    expect(rows.find((r) => r.id === 'p')!.themes).toEqual(['fork', 'pin']);
    expect(dropped).toBe(0);
  });

  it('drops a puzzle whose solution does not replay and takes the next one', () => {
    const selector = new BucketSelector(1);
    selector.add(parsePuzzleRow(row('bad', 500, 99, 9000, 'fork', 'h7h6 d5d7'))!);
    selector.add(parsePuzzleRow(row('good', 500, 90, 2000))!);
    expect(selector.result()).toMatchObject({ rows: [{ id: 'good' }], dropped: 1 });
  });

  it('checks replays and writes compact rows', () => {
    expect(replays({ fen: FEN, moves: ['h7h6', 'd5c7', 'e8d7', 'c7a8'] })).toBe(true);
    expect(replays({ fen: FEN, moves: ['h7h6'] })).toBe(false);
    const r = parsePuzzleRow(row('a', 500, 90, 2000)) as PuzzleRow;
    expect(toLibraryFile([r]).puzzles).toEqual([['a', FEN, 'h7h6 d5c7 e8d7 c7a8', 500, 'fork']]);
  });
});
