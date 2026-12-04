// Engine load profile for sizing Kubernetes requests and limits; run inside the image by docker.yml.
// Usage: node --import tsx engine-load.mjs [repo root, default /app]
const root = process.argv[2] ?? '/app';
const { EnginePool } = await import(new URL(`file:///${root.replace(/^\//, '')}/apps/server/src/engine/pool.ts`).href);
const pool = new EnginePool();
const fens = [
  'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
  'r2q1rk1/pp2bppp/2n1pn2/3p4/3P4/2NBPN2/PP3PPP/R2Q1RK1 w - - 0 10',
  '8/5pk1/6p1/3R4/5P2/6PK/r7/8 b - - 0 45',
  'r1b2rk1/1pq1bppp/p1n1pn2/8/3NP3/2N1B3/PPPQBPPP/R4RK1 w - - 4 11',
];
const started = Date.now();
await Promise.all(Array.from({ length: 16 }, (_, i) => pool.search({ fen: fens[i % fens.length], depth: 17 }, { owner: `load-${i % 8}` })));
console.log(
  '16 depth-17 searches on 2 workers took',
  Date.now() - started,
  'ms; load process rss',
  Math.round(process.memoryUsage().rss / 1048576),
  'MiB',
);
await pool.close();
