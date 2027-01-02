import type { RoomRef, TournamentView } from '@rok/shared';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDLE_MS } from '../../sessions/service';
import { createLiveTestContext, type LiveTestContext, type Player, ROOM, tick } from '../../sessions/testing';
import { tournamentPairings, tournaments } from './schema';
import { PAIR_COOLDOWN_MS } from './service';

let t: LiveTestContext;
const players = new Map<string, Player>();

beforeEach(async () => {
  t = await createLiveTestContext();
  players.clear();
});

afterEach(() => t.close());

const tc = { initialMs: 180_000, incrementMs: 2_000 };

async function inRoom(...names: string[]): Promise<Player[]> {
  const list: Player[] = [];
  for (const name of names) {
    const p = t.signIn(name, name);
    await p.join();
    players.set(p.id, p);
    list.push(p);
  }
  return list;
}

const view = (id: string, viewer: Player | null = null): TournamentView => t.services.tournaments.view(id, viewer?.user ?? null);
const open = (id: string) => view(id).pairings.filter((p) => p.result === null);
const names = (id: string) => view(id).standings.map((s) => s.user.id);
const pairNames = (id: string) =>
  open(id)
    .map((p) => `${p.white.id}-${p.black?.id}`)
    .sort();

/** Ends a game on the board: 'white'/'black' wins (the other resigns) or a draw by agreement. */
async function play(sessionId: string, outcome: 'white' | 'black' | 'draw'): Promise<void> {
  const seats = t.services.sessions.view(sessionId, null).seats;
  const at = (seat: string) => {
    const userId = seats.find((s) => s.id === seat)?.user?.id;
    const p = userId ? players.get(userId) : undefined;
    if (!p) throw new Error(`Nobody in ${seat}`);
    return p;
  };
  const command = (p: Player, command: object) => p.api.sessions.command({ id: sessionId, rev: 0, command: command as never });
  if (outcome === 'draw') {
    await command(at('white'), { type: 'draw', action: 'offer' });
    await command(at('black'), { type: 'draw', action: 'offer' });
  } else {
    await command(at(outcome === 'white' ? 'black' : 'white'), { type: 'resign' });
  }
}

/** Finishes the game `winner` is playing, with them winning. */
async function win(id: string, winner: Player): Promise<void> {
  const game = open(id).find((p) => p.white.id === winner.id || p.black?.id === winner.id);
  if (!game?.sessionId) throw new Error(`${winner.id} isn't playing`);
  await play(game.sessionId, game.white.id === winner.id ? 'white' : 'black');
}

async function arena(host: Player, durationMinutes = 30, startDelayMinutes = 0) {
  const { id } = await host.api.tournaments.create({ format: 'arena', room: ROOM, timeControl: tc, durationMinutes, startDelayMinutes });
  return id;
}

describe('arena', () => {
  it('pairs everyone free, then the closest scores, never the same two in a row', async () => {
    const [a, b, c, d] = await inRoom('a', 'b', 'c', 'd');
    const id = await arena(a!);
    for (const p of [b!, c!, d!]) await p.api.tournaments.join({ id });
    await expect(b!.api.tournaments.start({ id })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await a!.api.tournaments.start({ id });

    expect(view(id)).toMatchObject({ status: 'running', endsAt: t.time.now() + 30 * 60_000 });
    expect(pairNames(id)).toEqual(['a-b', 'c-d']);
    const game = t.services.sessions.view(open(id).find((p) => p.white.id === 'a')?.sessionId ?? '', null);
    expect(game).toMatchObject({ mode: 'standard', status: 'active', tournamentId: id });

    await win(id, a!);
    await expect(a!.api.sessions.rematch({ id: game.id })).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    await win(id, c!);
    expect(open(id)).toEqual([]);
    // Everyone gets a moment to see the result first.
    t.time.advance(PAIR_COOLDOWN_MS - 1);
    expect(open(id)).toEqual([]);
    t.time.advance(1);
    // Winners meet winners.
    expect(pairNames(id)).toEqual(['a-c', 'b-d']);
  });

  it('keeps an odd player waiting for the next free one instead of a rematch', async () => {
    const [a, b, c] = await inRoom('a', 'b', 'c');
    const id = await arena(a!);
    await b!.api.tournaments.join({ id });
    await c!.api.tournaments.join({ id });
    await a!.api.tournaments.start({ id });
    expect(pairNames(id)).toEqual(['a-b']);

    await win(id, a!);
    t.time.advance(PAIR_COOLDOWN_MS);
    expect(pairNames(id)).toEqual(['c-a']);
    expect(view(id).standings.find((s) => s.user.id === 'b')?.sessionId).toBeNull();

    await win(id, c!);
    t.time.advance(PAIR_COOLDOWN_MS);
    // a just played c, so b gets the next game against the closest score.
    expect(pairNames(id)).toHaveLength(1);
    expect(pairNames(id)[0]).toContain('b');
  });

  it('scores streaks: double points after two wins until a game is not won', async () => {
    const [a, b] = await inRoom('a', 'b');
    const id = await arena(a!);
    await b!.api.tournaments.join({ id });
    await a!.api.tournaments.start({ id });

    // With only two players they may play each other again.
    for (let i = 0; i < 3; i++) {
      await win(id, a!);
      t.time.advance(PAIR_COOLDOWN_MS);
    }
    expect(view(id).standings[0]).toMatchObject({ user: { id: 'a' }, points: 8, onFire: true });
    const game = open(id)[0];
    await play(game?.sessionId ?? '', 'draw');
    t.time.advance(PAIR_COOLDOWN_MS);
    await win(id, a!);
    const top = view(id).standings[0];
    expect(top?.sheet.map((e) => [e.result, e.points, e.fire])).toEqual([
      ['win', 2, false],
      ['win', 2, false],
      ['win', 4, true],
      ['draw', 2, true],
      ['win', 2, false],
    ]);
    expect(top).toMatchObject({ points: 12, wins: 4, draws: 1, onFire: false });
    expect(view(id).standings[1]).toMatchObject({ user: { id: 'b' }, points: 1 });
  });

  it('lets players join late, and pause and come back', async () => {
    const [a, b, c] = await inRoom('a', 'b', 'c');
    const id = await arena(a!);
    await b!.api.tournaments.join({ id });
    await a!.api.tournaments.start({ id });
    await win(id, b!);
    await a!.api.tournaments.pause({ id, paused: true });
    t.time.advance(10 * 60_000);
    expect(open(id)).toEqual([]);

    await c!.api.tournaments.join({ id });
    expect(pairNames(id)).toEqual(['b-c']);
    expect(view(id, c!).you).toMatchObject({ joined: true, sessionId: open(id)[0]?.sessionId });

    await a!.api.tournaments.pause({ id, paused: false });
    expect(open(id)).toHaveLength(1);

    const late = t.signIn('d', 'd');
    players.set('d', late);
    await expect(late.api.tournaments.join({ id })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await late.join();
    await late.api.tournaments.join({ id });
    expect(pairNames(id)).toEqual(['b-c', 'd-a']);
  });

  it('only pairs players who are online, and pairs them as soon as they come back', async () => {
    const [a, b, c] = await inRoom('a', 'b', 'c');
    const d = t.signIn('d', 'd');
    players.set('d', d);
    const id = await arena(a!);
    const connection = await d.join();
    for (const p of [b!, c!, d]) await p.api.tournaments.join({ id });
    await connection.leave();
    await tick();
    await a!.api.tournaments.start({ id });
    expect(pairNames(id)).toEqual(['a-b']);
    await d.join();
    expect(pairNames(id)).toEqual(['a-b', 'c-d']);
  });

  it('stops pairing when time is up, counts the games still running, then shows the podium', async () => {
    const [a, b, c, d] = await inRoom('a', 'b', 'c', 'd');
    const id = await arena(a!, 10);
    const events: string[] = [];
    t.services.events.on('tournament.started', (e) => events.push(`started ${e.tournamentId} ${e.communityId}`));
    t.services.events.on('tournament.finished', (e) => events.push(`finished ${e.tournamentId} ${e.winnerId}`));
    for (const p of [b!, c!, d!]) await p.api.tournaments.join({ id });
    await a!.api.tournaments.start({ id });
    await win(id, a!);
    // c and d keep their game open, so it runs past the end of the arena.
    const cd = open(id)[0]?.sessionId ?? '';
    await c!.watch(cd);
    await d!.watch(cd);
    t.time.advance(10 * 60_000);
    expect(view(id).status).toBe('finishing');
    expect(events).toEqual([`started ${id} w:room1`]);
    expect(pairNames(id)).toEqual(['c-d']);
    await expect(d!.api.tournaments.join({ id })).rejects.toMatchObject({ code: 'CONFLICT' });

    await win(id, d!);
    t.time.advance(PAIR_COOLDOWN_MS);
    expect(open(id)).toEqual([]);
    expect(view(id)).toMatchObject({ status: 'finished', endedAt: t.time.now() - PAIR_COOLDOWN_MS });
    expect(names(id).slice(0, 2)).toEqual(['a', 'd']);
    const [summary] = t.services.tournaments.summaries('w:room1');
    expect(summary?.podium.map((u) => u.id)).toEqual(['a', 'd', 'b']);
    expect(events).toEqual([`started ${id} w:room1`, `finished ${id} a`]);
  });

  it('starts by itself after the delay, and settles a game nobody moves in after the safety deadline', async () => {
    const [a, b] = await inRoom('a', 'b');
    const id = await arena(a!, 10, 5);
    await b!.api.tournaments.join({ id });
    expect(view(id)).toMatchObject({ status: 'waiting', startsAt: t.time.now() + 5 * 60_000 });
    t.time.advance(5 * 60_000);
    expect(view(id).status).toBe('running');
    expect(open(id)).toHaveLength(1);
    const sessionId = open(id)[0]?.sessionId ?? '';
    // Both have the game open but nobody moves, so its clocks never start.
    await a!.watch(sessionId);
    await b!.watch(sessionId);

    t.time.advance(10 * 60_000);
    expect(view(id).status).toBe('finishing');
    // Two full clocks and a minute later the tournament settles it: both were there, so a draw.
    t.time.advance(2 * tc.initialMs + 80 * tc.incrementMs + 60_000);
    expect(view(id).pairings[0]).toMatchObject({ result: 'draw', forfeit: true });
    expect(view(id).status).toBe('finished');
    expect(t.services.sessions.view(sessionId, null).result).toEqual({ kind: 'draw', winners: [], reason: 'forfeit' });
  });

  it('pauses both players when their game ends because neither had it open', async () => {
    const [a, b] = await inRoom('a', 'b');
    const id = await arena(a!);
    await b!.api.tournaments.join({ id });
    await a!.api.tournaments.start({ id });
    expect(open(id)).toHaveLength(1);
    t.time.advance(IDLE_MS);
    expect(view(id).pairings[0]?.result).toBe('aborted');
    t.time.advance(PAIR_COOLDOWN_MS);
    expect(open(id)).toEqual([]);
    expect(view(id).standings.map((s) => s.paused)).toEqual([true, true]);
  });

  it('scores each session once, however often its end is reported', async () => {
    const [a, b] = await inRoom('a', 'b');
    const id = await arena(a!);
    await b!.api.tournaments.join({ id });
    await a!.api.tournaments.start({ id });
    const sessionId = open(id)[0]?.sessionId ?? '';
    await play(sessionId, 'white');
    const event = {
      sessionId,
      mode: 'standard',
      config: { timeControl: tc, color: 'white' },
      roomId: 'w:room1',
      guildId: null,
      origin: { kind: 'tournament' as const, tournamentId: id },
      seats: [],
      result: { kind: 'win' as const, winners: ['black'], reason: 'resign' },
      gameIds: [],
      endedAt: t.time.now(),
    };
    t.services.events.emit('session.finished', event);
    t.services.events.emit('session.finished', event);
    expect(view(id).pairings).toHaveLength(1);
    expect(view(id).standings.map((s) => [s.user.id, s.points])).toEqual([
      ['a', 2],
      ['b', 0],
    ]);
  });

  it('never pairs two players when one blocked the other, in a server too', async () => {
    const [a, b, c] = await inRoom('a', 'b', 'c');
    await b!.api.safety.block({ userId: 'a' });
    const id = await arena(a!);
    await b!.api.tournaments.join({ id });
    await a!.api.tournaments.start({ id });
    expect(open(id)).toEqual([]);
    await c!.api.tournaments.join({ id });
    expect(pairNames(id)).toHaveLength(1);
    expect(pairNames(id)[0]).toContain('c');
  });

  it("doesn't count aborted games", async () => {
    const [a, b] = await inRoom('a', 'b');
    const id = await arena(a!);
    await b!.api.tournaments.join({ id });
    await a!.api.tournaments.start({ id });
    const sessionId = open(id)[0]?.sessionId ?? '';
    await a!.api.sessions.command({ id: sessionId, rev: 0, command: { type: 'abort' } });
    expect(view(id).pairings[0]?.result).toBe('aborted');
    expect(view(id).standings.every((s) => s.games === 0)).toBe(true);
  });

  it('resumes after a restart: games keep counting and the clock still ends the arena', async () => {
    const [a, b, c, d] = await inRoom('a', 'b', 'c', 'd');
    const id = await arena(a!, 10);
    for (const p of [b!, c!, d!]) await p.api.tournaments.join({ id });
    await a!.api.tournaments.start({ id });
    const endsAt = view(id).endsAt;
    const first = open(id).find((p) => p.white.id === 'a');
    const second = open(id).find((p) => p.white.id === 'c');

    await t.restart(60_000);
    for (const p of [a!, b!, c!, d!]) await p.join();
    // c and d keep their game open, so it isn't ended for idleness while the arena runs out.
    await c!.watch(second?.sessionId ?? '');
    await d!.watch(second?.sessionId ?? '');
    await play(first?.sessionId ?? '', 'white');
    t.time.advance(PAIR_COOLDOWN_MS);
    expect(view(id).standings[0]).toMatchObject({ user: { id: 'a' }, points: 2 });
    // b is free again but only d's game is still going, so b waits.
    expect(open(id).map((p) => p.sessionId)).toEqual([second?.sessionId]);

    t.time.advance((endsAt ?? 0) - t.time.now());
    expect(view(id).status).toBe('finishing');
    await play(second?.sessionId ?? '', 'draw');
    expect(view(id).status).toBe('finished');
  });

  it('settles a game that ended while the server was down', async () => {
    const [a, b] = await inRoom('a', 'b');
    const id = await arena(a!);
    await b!.api.tournaments.join({ id });
    await a!.api.tournaments.start({ id });
    const sessionId = open(id)[0]?.sessionId ?? '';
    // The session stores its end, but the tournament never hears about it.
    t.services.tournaments.stop();
    await play(sessionId, 'black');
    await t.restart();
    expect(view(id).pairings[0]).toMatchObject({ sessionId, result: 'black' });
  });
});

describe('round robin', () => {
  async function roundRobin(host: Player, ids: string[]) {
    const { id } = await host.api.tournaments.create({ format: 'roundRobin', room: ROOM, timeControl: tc, playerIds: ids });
    return id;
  }

  it('plays every pairing once, round by round, and ranks the result', async () => {
    const [a, b] = await inRoom('a', 'b', 'c', 'd');
    const id = await roundRobin(a!, ['a', 'b', 'c', 'd']);
    expect(view(id)).toMatchObject({ status: 'waiting', round: 0, totalRounds: 3 });
    await expect(b!.api.tournaments.join({ id })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    const finished: (string | null)[] = [];
    t.services.events.on('tournament.finished', (e) => finished.push(e.winnerId));
    await a!.api.tournaments.start({ id });

    const met = new Set<string>();
    for (let round = 1; round <= 3; round++) {
      expect(view(id).round).toBe(round);
      const games = open(id);
      expect(games).toHaveLength(2);
      if (round < 3) expect(view(id, a!).you?.next?.round).toBe(round + 1);
      for (const g of games) {
        met.add([g.white.id, g.black?.id].sort().join('-'));
        // a wins everything; b beats c and d; c and d draw.
        const ids = [g.white.id, g.black?.id];
        const outcome = ids.includes('a')
          ? g.white.id === 'a'
            ? 'white'
            : 'black'
          : ids.includes('b')
            ? g.white.id === 'b'
              ? 'white'
              : 'black'
            : 'draw';
        await play(g.sessionId ?? '', outcome);
      }
    }
    expect(met.size).toBe(6);
    expect(view(id).status).toBe('finished');
    expect(finished).toEqual(['a']);
    expect(view(id).standings.map((s) => [s.user.id, s.points])).toEqual([
      ['a', 3],
      ['b', 2],
      ['c', 0.5],
      ['d', 0.5],
    ]);
  });

  it('gives each player one bye with an odd count', async () => {
    const [a] = await inRoom('a', 'b', 'c');
    const id = await roundRobin(a!, ['a', 'b', 'c']);
    await a!.api.tournaments.start({ id });
    for (let round = 1; round <= 3; round++) {
      const games = view(id).pairings.filter((p) => p.round === round);
      expect(games.filter((p) => p.result === 'bye')).toHaveLength(1);
      for (const g of games.filter((p) => p.result === null)) await play(g.sessionId ?? '', 'draw');
    }
    const byes = view(id)
      .pairings.filter((p) => p.result === 'bye')
      .map((p) => p.white.id);
    expect(byes.sort()).toEqual(['a', 'b', 'c']);
    expect(view(id).status).toBe('finished');
    expect(view(id).standings.every((s) => s.points === 1 && s.games === 2)).toBe(true);
  });

  it('replays an aborted game, and the host can force the next round', async () => {
    const [a, b] = await inRoom('a', 'b', 'c', 'd');
    const id = await roundRobin(a!, ['a', 'b', 'c', 'd']);
    await a!.api.tournaments.start({ id });
    const [first, second] = open(id);
    const aborted = first?.sessionId ?? '';
    const white = players.get(first?.white.id ?? '');
    await white!.api.sessions.command({ id: aborted, rev: 0, command: { type: 'abort' } });
    const replay = open(id).find((p) => p.id === first?.id);
    expect(replay?.sessionId).not.toBe(aborted);
    expect(replay?.sessionId).toBeTruthy();

    await play(replay?.sessionId ?? '', 'white');
    // The other game: only black has it open.
    const blackOfSecond = players.get(second?.black?.id ?? '');
    const watching = await blackOfSecond!.watch(second?.sessionId ?? '');
    await expect(b!.api.tournaments.forceNextRound({ id })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await a!.api.tournaments.forceNextRound({ id });
    await watching.close();
    expect(view(id).pairings.find((p) => p.id === second?.id)).toMatchObject({ result: 'black', forfeit: true });
    expect(t.services.sessions.view(second?.sessionId ?? '', null).status).not.toBe('active');
    expect(view(id).round).toBe(2);
    expect(open(id)).toHaveLength(2);
  });

  it('forfeits the games of a player who withdraws', async () => {
    const [a, b] = await inRoom('a', 'b', 'c', 'd');
    const id = await roundRobin(a!, ['a', 'b', 'c', 'd']);
    await a!.api.tournaments.start({ id });
    await b!.api.tournaments.withdraw({ id });
    const mine = view(id).pairings.filter((p) => p.white.id === 'b' || p.black?.id === 'b');
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ forfeit: true, result: mine[0]?.white.id === 'b' ? 'black' : 'white' });

    for (let round = 1; round <= 3; round++) {
      for (const g of open(id)) await play(g.sessionId ?? '', 'draw');
    }
    expect(view(id).status).toBe('finished');
    const bGames = view(id).pairings.filter((p) => p.white.id === 'b' || p.black?.id === 'b');
    expect(bGames).toHaveLength(3);
    expect(bGames.every((p) => p.forfeit)).toBe(true);
    // The game in progress was a real session; the later ones were never started.
    expect(bGames.filter((p) => p.sessionId === null)).toHaveLength(2);
    expect(view(id).standings.at(-1)).toMatchObject({ user: { id: 'b' }, points: 0, withdrawn: true });
  });

  it('picks up after a restart', async () => {
    const [a] = await inRoom('a', 'b', 'c', 'd');
    const id = await roundRobin(a!, ['a', 'b', 'c', 'd']);
    await a!.api.tournaments.start({ id });
    await play(open(id)[0]?.sessionId ?? '', 'white');
    await t.restart(30_000);
    await play(open(id)[0]?.sessionId ?? '', 'black');
    expect(view(id).round).toBe(2);
    expect(open(id)).toHaveLength(2);
  });

  it('settles a forced game on the board with the same result, replay included', async () => {
    const [a] = await inRoom('a', 'b', 'c', 'd');
    const id = await roundRobin(a!, ['a', 'b', 'c', 'd']);
    await a!.api.tournaments.start({ id });
    const [game] = open(id);
    const sessionId = game?.sessionId ?? '';
    const white = players.get(game?.white.id ?? '')!;
    const black = players.get(game?.black?.id ?? '')!;
    // Both have moved, so a walkout would count as abandonment on the board.
    for (const [p, uci, ply] of [
      [white, 'e2e4', 0],
      [black, 'e7e5', 1],
      [white, 'g1f3', 2],
      [black, 'b8c6', 3],
    ] as const) {
      await p.api.sessions.command({ id: sessionId, rev: 0, command: { type: 'move', uci, ply } });
    }
    const watching = await white.watch(sessionId);
    await a!.api.tournaments.forceNextRound({ id });
    await watching.close();

    expect(view(id).pairings.find((p) => p.sessionId === sessionId)).toMatchObject({ result: 'white', forfeit: true });
    const board = t.services.sessions.view(sessionId, null);
    expect(board.result).toEqual({ kind: 'win', winners: ['white'], reason: 'forfeit' });
    // Nobody had the other game open: both lose, and its board ends without a result.
    const other = view(id).pairings.find((p) => p.round === 1 && p.sessionId !== sessionId);
    expect(other).toMatchObject({ result: 'doubleForfeit', forfeit: true });
    expect(t.services.sessions.view(other?.sessionId ?? '', null).result).toEqual({
      kind: 'aborted',
      winners: [],
      reason: 'double_forfeit',
    });
    for (const gameId of board.gameIds) expect(t.services.games.get(gameId)?.result).toBe('1-0');
  });

  it("ends a withdrawing player's game on the board as a loss for them", async () => {
    const [a] = await inRoom('a', 'b', 'c', 'd');
    const id = await roundRobin(a!, ['a', 'b', 'c', 'd']);
    await a!.api.tournaments.start({ id });
    const game = open(id).find((p) => p.white.id === 'a' || p.black?.id === 'a');
    await a!.api.tournaments.withdraw({ id });
    const aWasWhite = game?.white.id === 'a';
    expect(view(id).pairings.find((p) => p.id === game?.id)).toMatchObject({ result: aWasWhite ? 'black' : 'white', forfeit: true });
    expect(t.services.sessions.view(game?.sessionId ?? '', null).result).toEqual({
      kind: 'win',
      winners: [aWasWhite ? 'black' : 'white'],
      reason: 'forfeit',
    });
  });

  it('scores a game nobody showed up for as a double forfeit and moves on', async () => {
    const [a] = await inRoom('a', 'b', 'c', 'd');
    const id = await roundRobin(a!, ['a', 'b', 'c', 'd']);
    await a!.api.tournaments.start({ id });
    t.time.advance(IDLE_MS);
    expect(
      view(id)
        .pairings.filter((p) => p.round === 1)
        .map((p) => [p.result, p.forfeit]),
    ).toEqual([
      ['doubleForfeit', true],
      ['doubleForfeit', true],
    ]);
    expect(view(id).round).toBe(2);
  });

  it('commits a round before launching its games, and launches them after a crash in between', async () => {
    const [a] = await inRoom('a', 'b', 'c', 'd');
    const id = await roundRobin(a!, ['a', 'b', 'c', 'd']);
    const crash = vi.spyOn(t.services.sessions, 'startMatch').mockImplementationOnce(() => {
      throw new Error('crash');
    });
    await expect(a!.api.tournaments.start({ id })).rejects.toThrow();
    crash.mockRestore();
    expect(view(id).round).toBe(1);
    expect(open(id)).toHaveLength(2);
    expect(open(id).every((p) => p.sessionId === null)).toBe(true);

    await t.restart();
    expect(view(id).pairings).toHaveLength(2);
    expect(open(id).every((p) => p.sessionId !== null)).toBe(true);
    for (const g of open(id)) expect(t.services.sessions.view(g.sessionId ?? '', null).status).toBe('active');
  });

  it('plans the next round at startup when the last game ended right before a crash', async () => {
    const [a] = await inRoom('a', 'b', 'c', 'd');
    const id = await roundRobin(a!, ['a', 'b', 'c', 'd']);
    await a!.api.tournaments.start({ id });
    const round1 = open(id);
    // Results stored, next round never planned: the tournament stopped right after scoring.
    t.services.tournaments.stop();
    for (const g of round1) await play(g.sessionId ?? '', 'white');
    t.services.db
      .update(tournamentPairings)
      .set({ result: 'white', endedAt: t.time.now() })
      .where(eq(tournamentPairings.tournamentId, id))
      .run();

    await t.restart();
    expect(view(id).round).toBe(2);
    expect(open(id)).toHaveLength(2);
    expect(open(id).every((p) => p.sessionId !== null)).toBe(true);
  });

  it('needs room members, 3 to 10 of them', async () => {
    const [a] = await inRoom('a', 'b', 'c');
    await expect(
      a!.api.tournaments.create({ format: 'roundRobin', room: ROOM, timeControl: tc, playerIds: ['a', 'b'] }),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    await expect(
      a!.api.tournaments.create({ format: 'roundRobin', room: ROOM, timeControl: tc, playerIds: ['a', 'b', 'z'] }),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
  });
});

describe('room section', () => {
  it('lists the tournaments of the room', async () => {
    const [a, b] = await inRoom('a', 'b');
    const id = await arena(a!);
    expect(await b!.api.tournaments.listInRoom({ room: ROOM })).toMatchObject([
      { id, format: 'arena', status: 'waiting', players: [{ id: 'a' }] },
    ]);
    await b!.api.tournaments.join({ id });
    expect(t.services.rooms.snapshot('w:room1')?.sections.tournaments?.[0]?.players.map((u) => u.id)).toEqual(['a', 'b']);
  });

  it('drops a finished tournament from the room six hours after it ended, without another change', async () => {
    const a = t.signIn('a', 'a');
    players.set('a', a);
    const { snapshots } = await a.join();
    const [b] = await inRoom('b');
    const id = await arena(a, 10);
    await b!.api.tournaments.join({ id });
    await a.api.tournaments.start({ id });
    await play(open(id)[0]?.sessionId ?? '', 'white');
    await a.api.tournaments.pause({ id, paused: true });
    await b!.api.tournaments.withdraw({ id });
    t.time.advance(10 * 60_000);
    expect(t.services.tournaments.summaries('w:room1')).toMatchObject([{ id, status: 'finished' }]);

    t.time.advance(6 * 60 * 60_000);
    for (;;) {
      const snapshot = await snapshots.next();
      if (snapshot.sections.tournaments?.length === 0) break;
    }
    expect(t.services.tournaments.summaries('w:room1')).toEqual([]);
  });
});

describe('community', () => {
  /** Someone opens Rok in a Discord channel: a new Activity instance with these users in it. */
  function launch(instanceId: string, users: Player[], where: { guildId: string | null; channelId: string }): RoomRef {
    t.base.discord.addInstance(
      instanceId,
      users.map((u) => u.id),
      where,
    );
    return { kind: 'discord', instanceId };
  }

  function signIn(...names: string[]): Player[] {
    return names.map((name) => {
      const p = t.signIn(name, name);
      players.set(p.id, p);
      return p;
    });
  }

  const arenaIn = async (host: Player, room: RoomRef) =>
    (await host.api.tournaments.create({ format: 'arena', room, timeControl: tc, durationMinutes: 30, startDelayMinutes: 0 })).id;
  const listed = async (p: Player, room: RoomRef) => (await p.api.tournaments.listInRoom({ room })).map((s) => s.id);

  it("belongs to the server: every channel and every launch lists it, joins it and gets paired; other servers don't", async () => {
    const [a, b, c, x] = signIn('a', 'b', 'c', 'x');
    const general = launch('i1', [a!], { guildId: 'g1', channelId: 'general' });
    const first = await a!.join(general);
    const id = await arenaIn(a!, general);

    // Another channel of the server.
    const games = launch('i2', [b!], { guildId: 'g1', channelId: 'games' });
    await b!.join(games);
    expect(await listed(b!, games)).toEqual([id]);
    await b!.api.tournaments.join({ id });
    expect(t.services.rooms.snapshot('d:i2')).toMatchObject({ communityId: 'g1', sections: { tournaments: [{ id }] } });

    // Everyone closes Rok in #general, and it's launched there again later: a new instance.
    await first.leave();
    await tick();
    expect(t.services.rooms.get('d:i1')).toBeUndefined();
    const relaunch = launch('i3', [a!, c!], { guildId: 'g1', channelId: 'general' });
    await a!.join(relaunch);
    await c!.join(relaunch);
    expect(await listed(c!, relaunch)).toEqual([id]);
    await c!.api.tournaments.join({ id });
    expect(view(id, c).communityId).toBe('g1');

    // Another server neither sees it nor joins it.
    const other = launch('i4', [x!], { guildId: 'g2', channelId: 'general' });
    await x!.join(other);
    expect(await listed(x!, other)).toEqual([]);
    await expect(x!.api.tournaments.join({ id })).rejects.toMatchObject({ code: 'FORBIDDEN' });

    // a (in the relaunch) and b (in #games) play each other; the game is listed with a.
    await a!.api.tournaments.start({ id });
    expect(pairNames(id)).toEqual(['a-b']);
    expect(t.services.sessions.view(open(id)[0]?.sessionId ?? '', null).roomId).toBe('d:i3');
    await win(id, b!);
    t.time.advance(PAIR_COOLDOWN_MS);
    expect(pairNames(id)).toHaveLength(1);
    expect(pairNames(id)[0]).toContain('c');
  });

  it('belongs to the chat in DMs and group DMs, and to the room on the website', async () => {
    const [a, b, c] = signIn('a', 'b', 'c');
    const dm = launch('dm1', [a!, b!], { guildId: null, channelId: 'dm-ab' });
    await a!.join(dm);
    const id = await arenaIn(a!, dm);
    expect(view(id).communityId).toBe('dm-ab');
    const again = launch('dm2', [b!], { guildId: null, channelId: 'dm-ab' });
    await b!.join(again);
    expect(await listed(b!, again)).toEqual([id]);
    await b!.api.tournaments.join({ id });
    const otherDm = launch('dm3', [c!], { guildId: null, channelId: 'dm-ac' });
    await c!.join(otherDm);
    expect(await listed(c!, otherDm)).toEqual([]);

    await c!.join(ROOM);
    const web = await arenaIn(c!, ROOM);
    expect(view(web).communityId).toBe('w:room1');
    const elsewhere: RoomRef = { kind: 'web', code: 'room2' };
    await b!.join(elsewhere);
    expect(await listed(b!, elsewhere)).toEqual([]);
    await expect(b!.api.tournaments.join({ id: web })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('lists tournaments made before it kept their community with their server', async () => {
    const [a, b] = signIn('a', 'b');
    const room = launch('i1', [a!], { guildId: 'g1', channelId: 'general' });
    await a!.join(room);
    const id = await arenaIn(a!, room);
    t.services.db.update(tournaments).set({ communityId: null }).where(eq(tournaments.id, id)).run();
    await t.restart();

    const later = launch('i2', [b!], { guildId: 'g1', channelId: 'games' });
    await b!.join(later);
    expect(await listed(b!, later)).toEqual([id]);
    await b!.api.tournaments.join({ id });
    expect(view(id).communityId).toBe('g1');
  });
});
