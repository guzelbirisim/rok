import type { BughouseView, SessionView } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FLAG_DECIDE_MS } from '../../sessions/service';
import { createLiveTestContext, type LiveTestContext, type Player } from '../../sessions/testing';

let t: LiveTestContext;

beforeEach(async () => {
  t = await createLiveTestContext();
});

afterEach(() => t.close());

const SEATS = ['a-white', 'a-black', 'b-white', 'b-black'];
const view = (id: string, p?: Player): SessionView => t.services.sessions.view(id, p?.user ?? null);
const game = (id: string, p?: Player) => view(id, p).game as BughouseView;
const clock = (id: string, seat: string) => view(id).clocks?.[seat];

/** Four players at a 1+0 table, seated in seat order and started. */
async function startTable() {
  const players: Player[] = [];
  for (let i = 1; i <= 4; i++) {
    const p = t.signIn(String(i), `p${i}`);
    await p.join();
    players.push(p);
  }
  const host = players[0]!;
  const id = t.services.sessions.createTable(host.user, t.services.rooms.get('w:room1')!, 'bughouse', {
    timeControl: { initialMs: 60_000, incrementMs: 0 },
  });
  for (const [i, p] of players.entries()) {
    if (i === 0) continue;
    await p.api.sessions.sit({ id, seatId: SEATS[i]! });
    await p.api.sessions.ready({ id, ready: true });
  }
  await host.api.sessions.start({ id });
  // Everyone has the game open, so nobody counts as away.
  for (const p of players) await p.watch(id);
  return { id, players };
}

const move = (p: Player, id: string, board: 'a' | 'b', notation: string) =>
  p.api.sessions.command({
    id,
    rev: view(id).rev,
    command: { type: 'move', board, move: notation, ply: game(id).boards[board].moves.length },
  });

describe('bughouse sessions', () => {
  it('runs both boards clocks at once and ends the match on the first flag the winners take', async () => {
    const { id, players } = await startTable();
    const [aw, ab, bw] = players as [Player, Player, Player, Player];
    expect(view(id).status).toBe('active');

    t.time.advance(10_000);
    expect(clock(id, 'a-white')).toMatchObject({ remainingMs: 50_000, running: true });
    expect(clock(id, 'b-white')).toMatchObject({ remainingMs: 50_000, running: true });
    expect(clock(id, 'a-black')).toMatchObject({ remainingMs: 60_000, running: false });

    await move(aw, id, 'a', 'e2e4');
    await move(bw, id, 'b', 'd2d4');
    await move(ab, id, 'a', 'd7d5');
    await move(aw, id, 'a', 'e4d5');
    // The capture on board A went straight to board B black.
    expect(game(id).boards.b.pockets.black.p).toBe(1);
    await move(ab, id, 'a', 'd8d5');
    // Board A white has 50s left and runs out before board B black's 60s.

    t.time.advance(60_000);
    expect(view(id)).toMatchObject({ status: 'active', flagPending: { flagged: 'a-white', decidedBy: ['team2'] } });
    t.time.advance(FLAG_DECIDE_MS);
    expect(view(id).status).toBe('finished');
    expect(view(id).result).toEqual({ kind: 'win', winners: ['team2'], reason: 'timeout' });
    expect(game(id).outcome).toEqual({ winner: 'team2', board: 'a', reason: 'timeout' });
    expect(view(id).clocks?.['b-black']).toMatchObject({ remainingMs: 10_000, running: false });
  });

  it('pauses both boards on a flag and lets either winner decide', async () => {
    const { id, players } = await startTable();
    const [aw, ab, bw, bb] = players as [Player, Player, Player, Player];
    await move(aw, id, 'a', 'e2e4');
    t.time.advance(5_000);
    await move(bw, id, 'b', 'd2d4');
    t.time.advance(55_000);
    // Board A black never moved: they flag, so team1 (board A white, board B black) decides.
    expect(view(id).flagPending).toMatchObject({ flagged: 'a-black', decidedBy: ['team1'] });
    expect(Object.values(view(id).clocks ?? {}).some((c) => c.running)).toBe(false);
    await expect(move(bb, id, 'b', 'e7e5')).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(ab.api.sessions.decideFlag({ id, keep: true })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(bw.api.sessions.decideFlag({ id, keep: false })).rejects.toMatchObject({ code: 'FORBIDDEN' });

    // The partner on the other board answers for the team.
    await bb.api.sessions.decideFlag({ id, keep: true });
    await expect(aw.api.sessions.decideFlag({ id, keep: false })).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(view(id)).toMatchObject({
      status: 'active',
      flagPending: null,
      clocks: { 'a-black': { remainingMs: 120_000, running: true }, 'b-black': { remainingMs: 5_000, running: true } },
    });
    await move(ab, id, 'a', 'e7e5');
    expect(game(id).boards.a.moves).toHaveLength(2);
  });

  it('ends without a winner when both boards flag at the same instant', async () => {
    const untouched = await startTable();
    t.time.advance(60_000);
    expect(view(untouched.id).result).toEqual({ kind: 'aborted', winners: [], reason: 'aborted' });

    const { id, players } = await startTable();
    await move(players[0]!, id, 'a', 'e2e4');
    await move(players[1]!, id, 'a', 'e7e5');
    // Board A white and board B white (opposite teams) both have 60s left from the same instant.
    t.time.advance(60_000);
    expect(view(id).result).toEqual({ kind: 'draw', winners: [], reason: 'timeout' });
  });

  it('lets a player resign for the team', async () => {
    const { id, players } = await startTable();
    await players[3]!.api.sessions.command({ id, rev: view(id).rev, command: { type: 'resign' } });
    expect(view(id).result).toEqual({ kind: 'win', winners: ['team2'], reason: 'resign' });
  });
});
