import type { RoomBoards, WatchBoardsInput } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLiveTestContext, type LiveTestContext, type Player, tick } from '../../sessions/testing';
import { BOARD_FEED_INTERVAL_MS, ENDED_LINGER_MS } from './service';

let t: LiveTestContext;
const ROOM_ID = 'w:room1';
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

beforeEach(async () => {
  t = await createLiveTestContext();
});

afterEach(() => t.close());

/** A board feed for the room, pulled one snapshot at a time; `pending()` is true while no new one has come. */
function follow(selection: WatchBoardsInput = {}, viewerId = '1') {
  const controller = new AbortController();
  const it = t.services.roomBoards.watch(ROOM_ID, viewerId, selection, undefined, controller.signal);
  let waiting: Promise<IteratorResult<RoomBoards>> | null = null;
  let arrived = false;
  return {
    async next(): Promise<RoomBoards> {
      waiting ??= it.next();
      const r = await waiting;
      waiting = null;
      arrived = false;
      if (r.done) throw new Error('Feed ended');
      return r.value;
    },
    async pending(): Promise<boolean> {
      waiting ??= it.next();
      void waiting.then(() => {
        arrived = true;
      });
      await tick();
      return !arrived;
    },
    async close() {
      controller.abort();
      await tick();
    },
  };
}

async function players(n: number): Promise<Player[]> {
  const list: Player[] = [];
  for (let i = 1; i <= n; i++) {
    const p = t.signIn(String(i), `p${i}`);
    await p.join();
    list.push(p);
  }
  return list;
}

/** A Classic game in the room, untimed, the first player White. */
function startClassic(white: Player, black: Player): string {
  return t.services.sessions.startMatch({
    mode: 'standard',
    config: { timeControl: null, color: 'white' },
    players: [white.user, black.user],
    roomId: ROOM_ID,
    guildId: null,
    origin: { kind: 'table' },
  });
}

async function move(p: Player, id: string, uci: string) {
  const view = t.services.sessions.view(id, null);
  if (view.mode !== 'standard' || !view.game) throw new Error('Not a Classic game');
  await p.api.sessions.command({ id, rev: view.rev, command: { type: 'move', uci, ply: view.game.moves.length } });
}

const fenOf = (boards: RoomBoards, id: string) => boards.games.find((g) => g.id === id)?.boards[0]?.fen;

describe('room board feed', () => {
  it('sends a change at once after a quiet spell, then at most one update per interval', async () => {
    const [ann, bo] = await players(2);
    const id = startClassic(ann!, bo!);
    const feed = follow();
    const first = await feed.next();
    expect(first.games).toHaveLength(1);
    expect(first.games[0]).toMatchObject({ id, mode: 'standard', status: 'active' });
    expect(first.games[0]?.boards[0]).toMatchObject({ fen: START, turn: 'white', lastMove: null });
    expect(first.games[0]?.boards[0]?.sides).toEqual({
      white: { seats: ['white'], clock: null },
      black: { seats: ['black'], clock: null },
    });

    t.time.advance(BOARD_FEED_INTERVAL_MS);
    await move(ann!, id, 'e2e4');
    const afterE4 = await feed.next();
    expect(afterE4.games[0]?.boards[0]).toMatchObject({ turn: 'black', lastMove: { from: 'e2', to: 'e4' } });

    // Two more moves inside the interval: nothing yet, then one update with both.
    await move(bo!, id, 'e7e5');
    await move(ann!, id, 'g1f3');
    expect(await feed.pending()).toBe(true);
    t.time.advance(BOARD_FEED_INTERVAL_MS - 1);
    expect(await feed.pending()).toBe(true);
    t.time.advance(1);
    const coalesced = await feed.next();
    expect(fenOf(coalesced, id)).toBe('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2');
    expect(await feed.pending()).toBe(true);
    await feed.close();
  });

  it('projects a changed game once for the whole room, not once per watcher, and leaves the others be', async () => {
    const [ann, bo, cy, di] = await players(4);
    const id = startClassic(ann!, bo!);
    const other = startClassic(cy!, di!);
    const feeds = [follow(), follow(), follow()];
    for (const f of feeds) await f.next();
    t.time.advance(BOARD_FEED_INTERVAL_MS);
    const { rev } = t.services.sessions.view(id, null);
    const project = vi.spyOn(t.services.sessions, 'view');
    await ann!.api.sessions.command({ id, rev, command: { type: 'move', uci: 'd2d4', ply: 0 } });
    for (const f of feeds) expect(fenOf(await f.next(), id)).toContain('3P4');
    const spectator = (game: string) => project.mock.calls.filter(([g, viewer]) => g === game && viewer === null);
    expect(spectator(id)).toHaveLength(1);
    expect(spectator(other)).toHaveLength(0);
    for (const f of feeds) await f.close();
  });

  it('sends a watcher only the boards it asked for, and nothing when those didn\'t change', async () => {
    const [ann, bo, cy, di] = await players(4);
    const first = startClassic(ann!, bo!);
    const second = startClassic(cy!, di!);
    const page = follow({ ids: [second] });
    expect((await page.next()).games.map((g) => g.id)).toEqual([second]);
    const own = follow({ limit: 1 }, '1');
    // Your own game comes first.
    expect(await own.next()).toMatchObject({ games: [{ id: first }], total: 2 });

    t.time.advance(BOARD_FEED_INTERVAL_MS);
    await move(ann!, first, 'e2e4');
    expect(fenOf(await own.next(), first)).toContain('4P3');
    expect(await page.pending()).toBe(true);
    await page.close();
    await own.close();
  });

  it('keeps a game that just ended listed with its result for a while', async () => {
    const [ann, bo] = await players(2);
    const id = startClassic(ann!, bo!);
    await move(ann!, id, 'e2e4');
    await move(bo!, id, 'e7e5');
    const feed = follow();
    await feed.next();
    t.time.advance(BOARD_FEED_INTERVAL_MS);
    await bo!.api.sessions.command({ id, rev: t.services.sessions.view(id, null).rev, command: { type: 'resign' } });
    const ended = await feed.next();
    expect(ended.games).toHaveLength(1);
    expect(ended.games[0]).toMatchObject({ id, status: 'finished', result: { kind: 'win', winners: ['white'] } });
    expect(ended.games[0]?.boards[0]?.turn).toBeNull();

    t.time.advance(ENDED_LINGER_MS);
    expect((await feed.next()).games).toEqual([]);
    await feed.close();
  });

  it('drops aborted games straight away', async () => {
    const [ann, bo] = await players(2);
    const id = startClassic(ann!, bo!);
    const feed = follow();
    await feed.next();
    t.time.advance(BOARD_FEED_INTERVAL_MS);
    await ann!.api.sessions.command({ id, rev: t.services.sessions.view(id, null).rev, command: { type: 'abort' } });
    expect((await feed.next()).games).toEqual([]);
    await feed.close();
  });

  it('never carries Bughouse partner hints', async () => {
    const seated = await players(4);
    const [host] = seated;
    const seats = ['a-white', 'a-black', 'b-white', 'b-black'];
    const id = t.services.sessions.createTable(host!.user, t.services.rooms.get(ROOM_ID)!, 'bughouse', {
      timeControl: { initialMs: 60_000, incrementMs: 0 },
    });
    for (const [i, p] of seated.entries()) {
      if (i === 0) continue;
      await p.api.sessions.sit({ id, seatId: seats[i]! });
      await p.api.sessions.ready({ id, ready: true });
    }
    await host!.api.sessions.start({ id });
    for (const p of seated) await p.watch(id);
    await host!.api.sessions.command({ id, rev: t.services.sessions.view(id, null).rev, command: { type: 'hint', hint: 'need-q' } });
    // The hint is real: the partner sees it.
    const partner = t.services.sessions.view(id, seated[3]!.user);
    expect(partner.mode === 'bughouse' && partner.game?.hints.map((h) => h.hint)).toEqual(['need-q']);

    const feed = follow();
    const boards = await feed.next();
    const game = boards.games[0];
    expect(game?.boards).toHaveLength(2);
    expect(game?.boards[1]?.sides).toEqual({
      white: { seats: ['b-white'], clock: 'b-white' },
      black: { seats: ['b-black'], clock: 'b-black' },
    });
    expect(JSON.stringify(boards)).not.toMatch(/need-q|hint/);
    await feed.close();
  });

  it('is only for people in the room', async () => {
    const outsider = t.signIn('9', 'zed');
    const sub = await outsider.api.rooms.watchBoards({ room: { kind: 'web', code: 'room1' } });
    await expect(sub[Symbol.asyncIterator]().next()).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
