import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../app';
import { createTestContext, type TestContext, type TestUser, testEnv } from '../../testing';
import { moveTimesFromPgn, openingName, parseTimeControl } from './mapping';
import { ChesscomService, linkCode, linkCodeKey } from './service';

const PGN = `[Event "Live Chess"]
[Site "Chess.com"]
[White "Alice"]
[Black "bob"]
[Result "1-0"]
[ECO "C50"]
[TimeControl "180+2"]

1. e4 {[%clk 0:03:01]} 1... e5 {[%clk 0:03:00.5]} 2. Bc4 {[%clk 0:02:59]} 2... Nc6 {[%clk 0:02:58]} 3. Qh5 {[%clk 0:02:55]} 3... Nf6 {[%clk 0:02:40]} 4. Qxf7# {[%clk 0:02:54]} 1-0`;

const WIN = {
  url: 'https://www.chess.com/game/live/1',
  pgn: PGN,
  time_control: '180+2',
  time_class: 'blitz',
  rules: 'chess',
  rated: true,
  end_time: 1_764_000_000,
  eco: 'https://www.chess.com/openings/Italian-Game-2...Nc6',
  white: { username: 'Alice', rating: 1500, result: 'win' },
  black: { username: 'bob', rating: 1450, result: 'checkmated' },
};
const VARIANT = {
  ...WIN,
  url: 'https://www.chess.com/game/live/2',
  rules: 'chess960',
  end_time: 1_764_100_000,
  white: { username: 'Alice', rating: 1500, result: 'agreed' },
  black: { username: 'bob', rating: 1450, result: 'agreed' },
};

/**
 * Fake chess.com: `location` is what the Location field of Alice's profile says right now;
 * while `hold` is set, profile answers wait for it.
 */
const chesscom = { location: 'Istanbul', calls: [] as string[], hold: null as Promise<void> | null };

async function fakeFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = String(input);
  chesscom.calls.push(url);
  if (chesscom.hold && url.endsWith('/player/alice')) await chesscom.hold;
  if (url === 'https://images.chesscomfiles.com/alice.png') return new Response('PNG', { headers: { 'content-type': 'image/png' } });
  if (url === 'https://images.chesscomfiles.com/svg.svg') return new Response('<svg/>', { headers: { 'content-type': 'image/svg+xml' } });
  // Real fetch with redirect: 'error' rejects on a 3xx; following it would land off chess.com.
  if (url === 'https://images.chesscomfiles.com/moved.png') {
    if (init?.redirect === 'error') throw new TypeError('fetch failed: redirect');
    return new Response('PNG', { headers: { 'content-type': 'image/png' } });
  }
  const profile = /^https:\/\/api\.chess\.com\/pub\/player\/(svgpic|moved)$/.exec(url);
  if (profile) {
    const avatar = profile[1] === 'svgpic' ? 'https://images.chesscomfiles.com/svg.svg' : 'https://images.chesscomfiles.com/moved.png';
    return Response.json({ username: profile[1], url: `https://www.chess.com/member/${profile[1]}`, avatar });
  }
  switch (url.replace('https://api.chess.com/pub', '')) {
    case '/player/alice':
      return Response.json({
        username: 'alice',
        url: 'https://www.chess.com/member/Alice',
        avatar: 'https://images.chesscomfiles.com/alice.png',
        location: chesscom.location,
        joined: 1_600_000_000,
      });
    case '/player/evil':
      return Response.json({ username: 'evil', url: 'https://www.chess.com/member/evil', avatar: 'https://evil.example/x.png' });
    case '/player/alice/stats':
      return Response.json({
        chess_blitz: { last: { rating: 1500, date: 1 }, best: { rating: 1600, date: 1 }, record: { win: 10, loss: 5, draw: 2 } },
        chess_rapid: { broken: true },
        puzzle_rush: { best: { total_attempts: 30, score: 25 } },
        tactics: { highest: { rating: 1800, date: 1 } },
      });
    case '/player/alice/games/archives':
      return Response.json({ archives: ['https://api.chess.com/pub/player/alice/games/2025/11'] });
    case '/player/alice/games/2025/11':
      return Response.json({ games: [WIN, VARIANT, { weird: true }] });
    default:
      return new Response('', { status: 404 });
  }
}

let t: TestContext;
let alice: TestUser;
let other: TestUser;

beforeEach(async () => {
  chesscom.location = 'Istanbul';
  chesscom.calls = [];
  chesscom.hold = null;
  vi.stubGlobal('fetch', fakeFetch);
  t = await createTestContext();
  alice = t.signIn('1', 'alice');
  other = t.signIn('2', 'other');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  t.close();
});

describe('username validation', () => {
  it('rejects bad usernames without calling chess.com', async () => {
    for (const username of ['ab', 'a b', 'x'.repeat(26), 'a.b.c']) {
      await expect(t.anon.chesscom.player({ username })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    }
    await expect(alice.api.chesscom.linkStart({ username: 'no way' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(chesscom.calls).toEqual([]);
  });

  it('explains when the player does not exist', async () => {
    await expect(t.anon.chesscom.player({ username: 'nobody_here' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message: 'No chess.com player with that name',
    });
  });
});

describe('link codes', () => {
  const key = linkCodeKey(testEnv.SESSION_SECRET);

  it('is the same for the same user and account, whatever the case', () => {
    expect(linkCode(key, '1', 'Alice')).toMatch(/^rok-[A-Z2-9]{4}$/);
    expect(linkCode(key, '1', 'ALICE')).toBe(linkCode(key, '1', 'alice'));
  });

  it('differs across users, accounts and server secrets', () => {
    const code = linkCode(key, '1', 'alice');
    expect(linkCode(key, '2', 'alice')).not.toBe(code);
    expect(linkCode(key, '1', 'bob')).not.toBe(code);
    expect(linkCode(linkCodeKey('another-secret-another-secret-123'), '1', 'alice')).not.toBe(code);
  });
});

describe('linking', () => {
  const aliceCode = () => linkCode(linkCodeKey(testEnv.SESSION_SECRET), '1', 'alice');

  /** Starts verifying while chess.com is slow; `answer()` lets chess.com reply. */
  async function verifyWhileSlow(user: TestUser) {
    const { promise, resolve } = Promise.withResolvers<void>();
    chesscom.hold = promise;
    const verifying = user.api.chesscom.linkVerify({ username: 'alice' });
    // Let the request reach chess.com before the test changes anything.
    await new Promise((r) => setImmediate(r));
    return {
      verifying,
      answer() {
        chesscom.hold = null;
        resolve();
      },
    };
  }

  it('ignores a verification that finishes after unlinking', async () => {
    chesscom.location = (await alice.api.chesscom.linkStart({ username: 'alice' })).code;
    const { verifying, answer } = await verifyWhileSlow(alice);
    await alice.api.chesscom.unlink();
    answer();
    await expect(verifying).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
    expect(await alice.api.chesscom.link()).toEqual({ linked: null, pending: null });
  });

  it('ignores a verification that finishes after starting another account', async () => {
    // Seen before, so starting it again answers from the cache while the check still waits for chess.com.
    await alice.api.chesscom.linkStart({ username: 'svgpic' });
    chesscom.location = (await alice.api.chesscom.linkStart({ username: 'alice' })).code;
    const { verifying, answer } = await verifyWhileSlow(alice);
    const other = await alice.api.chesscom.linkStart({ username: 'svgpic' });
    answer();
    await expect(verifying).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
    expect(await alice.api.chesscom.link()).toEqual({ linked: null, pending: other });
  });

  it('still links when the same account is started again during a check', async () => {
    chesscom.location = (await alice.api.chesscom.linkStart({ username: 'alice' })).code;
    const { verifying, answer } = await verifyWhileSlow(alice);
    const again = alice.api.chesscom.linkStart({ username: 'ALICE' });
    answer();
    await again;
    await expect(verifying).resolves.toMatchObject({ username: 'Alice' });
  });

  it('links only once the code shows up in the Location field', async () => {
    const { code, username } = await alice.api.chesscom.linkStart({ username: 'ALICE' });
    expect(code).toBe(aliceCode());
    expect(username).toBe('Alice');

    await expect(alice.api.chesscom.linkVerify({ username: 'Alice' })).rejects.toMatchObject({
      code: 'CONFLICT',
      message: `We can't see ${code} in the Location of Alice on chess.com yet. If you just saved it, chess.com takes a few minutes to show it, and we'll keep checking.`,
    });

    // The profile was cached by linkStart; verify must read it fresh.
    chesscom.location = `Istanbul ${code.toLowerCase()}`;
    await expect(alice.api.chesscom.linkVerify({ username: 'Alice' })).resolves.toMatchObject({ username: 'Alice' });

    expect((await t.anon.profile.summary({ userId: '1' })).chesscom).toMatchObject({ username: 'Alice' });
    expect(await alice.api.chesscom.link()).toMatchObject({ linked: { username: 'Alice' }, pending: null });
  });

  it('says so when the Location holds an older code', async () => {
    const code = aliceCode();
    const older = code === 'rok-23RX' ? 'rok-23RY' : 'rok-23RX';
    chesscom.location = `Istanbul ${older.toLowerCase()}`;
    await expect(alice.api.chesscom.linkVerify({ username: 'alice' })).rejects.toMatchObject({
      code: 'CONFLICT',
      message: `chess.com still shows ${older} in your Location. Put ${code} there instead. If you just saved it, chess.com takes a few minutes to show it, and we'll keep checking.`,
    });
  });

  it('verifies by username without starting first, also on a restarted server', async () => {
    const restarted = () => new ChesscomService(t.services.db, t.services.games, { contact: 'tests', secret: testEnv.SESSION_SECRET });
    const code = (await restarted().linkStart('1', 'alice')).code;
    expect(code).toBe(aliceCode());
    chesscom.location = code;
    await expect(restarted().linkVerify('1', 'alice')).resolves.toMatchObject({ username: 'Alice' });
    expect((await t.anon.profile.summary({ userId: '1' })).chesscom).toMatchObject({ username: 'Alice' });
  });

  it('falls back to the started account for a client that sends no username', async () => {
    await expect(alice.api.chesscom.linkVerify()).rejects.toMatchObject({
      code: 'PRECONDITION_FAILED',
      message: 'Start linking first to get a code.',
    });
    chesscom.location = (await alice.api.chesscom.linkStart({ username: 'alice' })).code;
    await expect(alice.api.chesscom.linkVerify()).resolves.toMatchObject({ username: 'Alice' });
  });

  it('keeps the same code when starting again for the same account', async () => {
    const first = await alice.api.chesscom.linkStart({ username: 'ALICE' });
    const again = await alice.api.chesscom.linkStart({ username: 'alice' });
    expect(again.code).toBe(first.code);
    expect(await alice.api.chesscom.link()).toEqual({ linked: null, pending: again });
  });

  it('moves the account to whoever verifies it last, and unlinks', async () => {
    chesscom.location = (await alice.api.chesscom.linkStart({ username: 'alice' })).code;
    await alice.api.chesscom.linkVerify({ username: 'alice' });
    const otherCode = (await other.api.chesscom.linkStart({ username: 'alice' })).code;
    expect(otherCode).not.toBe(aliceCode());
    chesscom.location = otherCode;
    await other.api.chesscom.linkVerify({ username: 'alice' });
    expect((await t.anon.profile.summary({ userId: '1' })).chesscom).toBeNull();
    expect((await t.anon.profile.summary({ userId: '2' })).chesscom).toMatchObject({ username: 'Alice' });

    await other.api.chesscom.unlink();
    expect((await t.anon.profile.summary({ userId: '2' })).chesscom).toBeNull();
  });

  it('needs a signed-in user', async () => {
    await expect(t.anon.chesscom.link()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });
});

describe('players', () => {
  it('returns ratings and skips malformed stats sections', async () => {
    const player = await t.anon.chesscom.player({ username: 'Alice' });
    expect(player).toMatchObject({
      username: 'Alice',
      avatarUrl: '/api/chesscom/players/alice/avatar',
      joinedAt: 1_600_000_000_000,
      ratings: { blitz: { rating: 1500, best: 1600, win: 10, loss: 5, draw: 2 } },
      puzzleRushBest: 25,
      tacticsHighest: 1800,
    });
    expect(player.ratings.rapid).toBeUndefined();
    expect(await t.anon.chesscom.archives({ username: 'alice' })).toEqual({ months: [{ year: 2025, month: 11 }] });
  });

  it('proxies the avatar with cache headers, only from chess.com hosts', async () => {
    const app = await buildApp(t.services);
    try {
      const res = await app.inject({ url: '/api/chesscom/players/alice/avatar' });
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toBe('image/png');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['content-security-policy']).toBe("default-src 'none'; sandbox");
      expect(res.body).toBe('PNG');
      expect((await app.inject({ url: '/api/chesscom/players/evil/avatar' })).statusCode).toBe(404);
      expect((await app.inject({ url: '/api/chesscom/players/nobody_here/avatar' })).statusCode).toBe(404);
      expect((await app.inject({ url: '/api/chesscom/players/a.b/avatar' })).statusCode).toBe(400);
      expect(chesscom.calls).not.toContain('https://evil.example/x.png');
      expect((await app.inject({ url: '/api/chesscom/players/svgpic/avatar' })).statusCode).toBe(404);
      expect((await app.inject({ url: '/api/chesscom/players/moved/avatar' })).statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('lists a month newest first and skips unreadable games', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.UTC(2026, 0, 15));
    const { games } = await t.anon.chesscom.games({ username: 'alice', year: 2025, month: 11 });
    expect(games.map((g) => g.url)).toEqual([VARIANT.url, WIN.url]);
    expect(games[0]).toMatchObject({ result: '1/2-1/2', termination: 'agreement', importable: false });
    expect(games[1]).toMatchObject({
      result: '1-0',
      termination: 'checkmate',
      eco: 'C50',
      opening: 'Italian Game',
      importable: true,
      importedId: null,
    });
    await expect(t.anon.chesscom.games({ username: 'alice', year: 2025, month: 13 })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(t.anon.chesscom.games({ username: 'alice', year: 2026, month: 2 })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      message: "That month hasn't happened yet",
    });
  });
});

describe('import', () => {
  const importGame = (u: TestUser, url = WIN.url) => u.api.chesscom.import({ username: 'alice', url, year: 2025, month: 11 });

  it('stores the game once per user', async () => {
    const first = await importGame(alice);
    expect(first.existing).toBe(false);

    const game = await t.anon.games.get({ id: first.id });
    expect(game).toMatchObject({
      origin: 'import',
      white: { kind: 'external', name: 'Alice', rating: 1500, site: 'chess.com' },
      black: { kind: 'external', name: 'bob', rating: 1450, site: 'chess.com' },
      source: { site: 'chess.com', url: WIN.url },
      result: '1-0',
      termination: 'checkmate',
      createdAt: 1_764_000_000_000,
      endedAt: 1_764_000_000_000,
      timeControl: { initialMs: 180_000, incrementMs: 2000 },
      moveTimes: [1000, 1500, 4000, 4500, 6000, 20000, 3000],
    });
    expect(game.moves).toEqual(['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7']);
    expect((await alice.api.games.list({})).items.map((g) => g.id)).toEqual([first.id]);

    expect(await importGame(alice)).toEqual({ id: first.id, existing: true });
    const byOther = await importGame(other);
    expect(byOther.existing).toBe(false);
    expect(byOther.id).not.toBe(first.id);

    const listed = await alice.api.chesscom.games({ username: 'alice', year: 2025, month: 11 });
    expect(listed.games[1]!.importedId).toBe(first.id);
  });

  it('dedupes imports running at the same time', async () => {
    const [a, b] = await Promise.all([importGame(alice), importGame(alice)]);
    expect(a.id).toBe(b.id);
    expect([a.existing, b.existing].sort()).toEqual([false, true]);
  });

  it('refuses variants, games that are not in the month and anonymous callers', async () => {
    await expect(importGame(alice, VARIANT.url)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(importGame(alice, 'https://www.chess.com/game/live/999')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(t.anon.chesscom.import({ username: 'alice', url: WIN.url, year: 2025, month: 11 })).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    });
  });
});

describe('mapping', () => {
  it('reads time controls, openings and clock times', () => {
    expect(parseTimeControl('600')).toEqual({ initialMs: 600_000, incrementMs: 0 });
    expect(parseTimeControl('1/86400')).toBeNull();
    expect(openingName('https://www.chess.com/openings/Sicilian-Defense-Old-Sicilian-3.Nf3')).toBe('Sicilian Defense Old Sicilian');
    expect(openingName('https://www.chess.com/openings/Indian-Game-Knights-Variation...4.Bg2-Bb7')).toBe('Indian Game Knights Variation');
    expect(openingName('https://www.chess.com/openings/Neo-Grunfeld-Defense-with-7.Qa4')).toBe('Neo Grunfeld Defense');
    expect(openingName(undefined)).toBeNull();
    // Clock comments that don't match the move count are ignored.
    expect(moveTimesFromPgn('1. e4 {[%clk 0:01:00]}', 2, { initialMs: 60_000, incrementMs: 0 }, true)).toBeNull();
  });
});
