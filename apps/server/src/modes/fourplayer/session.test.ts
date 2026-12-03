import type { FourPlayerView, SessionView } from '@chessdc/shared';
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
  it('plays a three-player FFA table: the empty seat is skipped and a flag turns a player grey', async () => {
    const { id, players } = await startTable(['red', 'yellow', 'green']);
    const [red, yellow, green] = players as [Player, Player, Player];
    expect(view(id).status).toBe('active');
    expect(game(id, red).legalMoves).toHaveLength(20);

    await move(red, id, 'h2h3');
    await expect(move(red, id, 'g2g3')).rejects.toMatchObject({ message: "It's not your turn" });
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
  });
});
