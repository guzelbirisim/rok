import type { FourPlayerView, ReplayOf, SessionView } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLiveTestContext, type LiveTestContext, type Player } from '../../sessions/testing';

let t: LiveTestContext;

beforeEach(async () => {
  t = await createLiveTestContext();
});

afterEach(() => t.close());

const view = (id: string, p?: Player): SessionView => t.services.sessions.view(id, p?.user ?? null);
const game = (id: string, p?: Player) => view(id, p).game as FourPlayerView;

/** Players seated at a 1+0 FFA table in the given seats, started, with the game open. */
async function startTable(seats: string[]) {
  const players: Player[] = [];
  for (const [i] of seats.entries()) {
    const p = t.signIn(String(i + 1), `p${i + 1}`);
    await p.join();
    players.push(p);
  }
  const host = players[0]!;
  const id = t.services.sessions.createTable(
    host.user,
    t.services.rooms.get('w:room1')!,
    'fourplayer',
    { variant: 'ffa', timeControl: { initialMs: 60_000, incrementMs: 0 } },
    seats[0],
  );
  for (const [i, p] of players.entries()) {
    if (i === 0) continue;
    await p.api.sessions.sit({ id, seatId: seats[i]! });
    await p.api.sessions.ready({ id, ready: true });
  }
  await host.api.sessions.start({ id });
  for (const p of players) await p.watch(id);
  return { id, players };
}

const move = (p: Player, id: string, uci: string) =>
  p.api.sessions.command({ id, rev: view(id).rev, command: { type: 'move', uci, ply: game(id).ply } });

describe('fourplayer sessions', () => {
  it('plays a 1v1v1 table: the empty seat is skipped, a flag turns a player grey, and the replay is stored', async () => {
    const { id, players } = await startTable(['red', 'yellow', 'green']);
    const [red, yellow, green] = players as [Player, Player, Player];
    expect(view(id).status).toBe('active');
    expect(game(id, red).legalMoves).toHaveLength(20);
    expect(game(id).pieces.some((p) => p.army === 'blue')).toBe(false);

    t.time.advance(2_000);
    await move(red, id, 'h2h3');
    await expect(move(red, id, 'g2g3')).rejects.toMatchObject({ message: "It's not your turn" });
    t.time.advance(3_000);
    await move(yellow, id, 'g13g12');
    await move(green, id, 'm8l8');
    expect(game(id).turn).toBe('red');
    expect(view(id).clocks?.red).toMatchObject({ running: true });

    // Red runs out of time: their king walks on its own and Yellow is up.
    t.time.advance(61_000);
    expect(game(id).players.red.status).toBe('zombie');
    expect(game(id).turn).toBe('yellow');
    expect(view(id).status).toBe('active');

    await yellow.api.sessions.command({ id, rev: view(id).rev, command: { type: 'resign' } });
    expect(view(id).status).toBe('finished');
    expect(view(id).result).toMatchObject({ kind: 'win', winners: ['green'] });

    const [gameId] = view(id).gameIds;
    const stored = t.services.games.get(gameId!)!;
    expect(stored.mode).toBe('fourplayer');
    expect(stored.meta?.seats?.map((s) => [s.seat, s.player.kind === 'user' && s.player.user.id])).toEqual([
      ['red', red.user.id],
      ['yellow', yellow.user.id],
      ['green', green.user.id],
    ]);
    const replay = stored.replay as ReplayOf<'fourplayer'>;
    expect(replay.start).toMatchObject({ variant: 'ffa', empty: ['blue'] });
    expect(replay.moves.map((m) => [m.by, m.move.action, m.at])).toEqual([
      ['red', { type: 'move', uci: 'h2h3' }, 2_000],
      ['yellow', { type: 'move', uci: 'g13g12' }, 5_000],
      ['green', { type: 'move', uci: 'm8l8' }, 5_000],
      // Red's 60 s ran out: 2 s on the first move, then 58 s from the moment Green moved.
      ['red', { type: 'resign', reason: 'timeout' }, 63_000],
      ['yellow', { type: 'resign', reason: 'resigned' }, 66_000],
    ]);
    expect(t.services.games.listForUser(green.user.id, 10).games.map((g) => g.id)).toEqual([gameId]);
  });
});
