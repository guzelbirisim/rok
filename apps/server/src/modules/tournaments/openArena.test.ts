import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLiveTestContext, type LiveTestContext, type Player } from '../../sessions/testing';
import { ARENA_REMIND_BEFORE_MS, nextOpenArena } from './openArena';
import { FIRST_MOVE_MS, FIRST_MOVE_PATIENCE_MS } from './service';

const HOUR = 3_600_000;
let t: LiveTestContext;

beforeEach(async () => {
  t = await createLiveTestContext();
});
afterEach(() => t.close());

const arena = (p: Player) => t.services.hub.view(p.id).arena!;

async function arrive(id: string) {
  const player = t.signIn(id, `user${id}`);
  await player.online();
  return player;
}

describe('the Open Arena', () => {
  it('starts every day at the same hour', () => {
    const noon = Date.UTC(2026, 11, 7, 12);
    expect(nextOpenArena(noon)).toBe(noon + 6 * HOUR);
    expect(nextOpenArena(noon + 6 * HOUR)).toBe(noon + 30 * HOUR);
  });

  it('takes anyone in no room, starts by itself, moves only Everyone ratings, and the next one follows', async () => {
    const [a, b] = [await arrive('1'), await arrive('2')];
    const { id, startsAt } = arena(a);
    expect(arena(a)).toMatchObject({ status: 'waiting', playerCount: 0, joined: false });
    for (const p of [a, b]) await p.api.tournaments.join({ id });
    expect(arena(a)).toMatchObject({ playerCount: 2, joined: true });

    t.time.advance(startsAt! - t.time.now());
    expect(arena(a)).toMatchObject({ id, status: 'running' });
    const game = t.services.hub.view('1').sessionId!;
    expect(t.services.sessions.view(game, null)).toMatchObject({ roomId: null, tournamentId: id });
    expect(t.services.sessions.guildOf(game)).toBeNull();

    // Joining again after a restart isn't needed, and tomorrow's arena already waits.
    t.time.advance(3 * HOUR);
    expect(arena(a)).toMatchObject({ status: 'waiting', startsAt: startsAt! + 24 * HOUR });
    await t.restart();
    expect(t.services.tournaments.summaries('everyone').filter((x) => x.startsAt === startsAt! + 24 * HOUR)).toHaveLength(1);
  });

  describe('first moves', () => {
    /** Two players in the arena, paired as it starts. */
    async function begin() {
      const players = [await arrive('1'), await arrive('2')];
      const { id, startsAt } = arena(players[0]!);
      for (const p of players) await p.api.tournaments.join({ id });
      t.time.advance(startsAt! - t.time.now());
      const view = () => t.services.tournaments.view(id, null);
      const game = view().pairings[0]!;
      const by = (userId: string) => players.find((p) => p.id === userId)!;
      const [white, black] = [by(game.white.id), by(game.black!.id)];
      const send = (p: Player, command: { type: 'move'; uci: string; ply: number } | { type: 'abort' }) =>
        p.api.sessions.command({ id: game.sessionId!, rev: 0, command });
      const paused = () =>
        view()
          .standings.filter((s) => s.paused)
          .map((s) => s.user.id);
      return { id, white, black, send, paused, result: () => view().pairings.find((p) => p.id === game.id)!.result };
    }

    it('calls a game off when White never starts, and pauses only White', async () => {
      const { id, white, paused, result } = await begin();
      t.time.advance(FIRST_MOVE_MS - 1);
      expect(result()).toBeNull();
      t.time.advance(1);
      expect(result()).toBe('aborted');
      expect(paused()).toEqual([white.id]);
      // No new games until they're back and say so.
      t.time.advance(60_000);
      expect(t.services.tournaments.view(id, null).pairings).toHaveLength(1);
      await white.api.tournaments.pause({ id, paused: false });
      expect(t.services.tournaments.view(id, null).pairings).toHaveLength(2);
    });

    it('gives Black their own time, however long White took', async () => {
      const { white, black, send, paused, result } = await begin();
      t.time.advance(FIRST_MOVE_MS - 1_000);
      await send(white, { type: 'move', uci: 'e2e4', ply: 0 });
      t.time.advance(FIRST_MOVE_MS);
      expect(result()).toBeNull();
      t.time.advance(1_000);
      expect(result()).toBe('aborted');
      expect(paused()).toEqual([black.id]);
    });

    it('leaves a game alone once both moved', async () => {
      const { white, black, send, paused, result } = await begin();
      await send(white, { type: 'move', uci: 'e2e4', ply: 0 });
      await send(black, { type: 'move', uci: 'e7e5', ply: 1 });
      t.time.advance(2 * FIRST_MOVE_MS + 1_000);
      expect(result()).toBeNull();
      expect(paused()).toEqual([]);
    });

    it('pauses White too when Black gives up waiting, but not when Black aborts at once', async () => {
      const first = await begin();
      await first.send(first.black, { type: 'abort' });
      expect(first.paused()).toEqual([]);
      t.time.advance(6_000);
      const { pairings } = t.services.tournaments.view(first.id, null);
      expect(pairings).toHaveLength(2);
      const again = pairings[0]!;
      t.time.advance(FIRST_MOVE_PATIENCE_MS);
      const black = [first.white, first.black].find((p) => p.id === again.black!.id)!;
      await black.api.sessions.command({ id: again.sessionId!, rev: 0, command: { type: 'abort' } });
      expect(first.paused()).toEqual([again.white.id]);
    });

    it('waits for players to come back after a restart', async () => {
      const { white } = await begin();
      t.time.advance(1_000);
      await t.restart();
      for (const id of ['1', '2']) await t.signIn(id, `user${id}`).online();
      const view = () => t.services.tournaments.view(t.services.hub.view('1').arena!.id, null);
      t.time.advance(FIRST_MOVE_MS + 1_000);
      expect(view().pairings[0]!.result).toBeNull();
      t.time.advance(60_000);
      expect(view().pairings.at(-1)!.result).toBe('aborted');
      expect(view().standings.find((s) => s.user.id === white.id)!.paused).toBe(true);
    });
  });

  it('leaves someone playing elsewhere alone, and never pairs a block', async () => {
    const players = [await arrive('1'), await arrive('2'), await arrive('3')];
    const [a, b, c] = players as [Player, Player, Player];
    const { id, startsAt } = arena(a);
    for (const p of players) await p.api.tournaments.join({ id });
    await a.api.safety.block({ userId: '2' });
    const invite = await c.api.friends.invite({ to: '1', setup: { mode: 'standard', config: { timeControl: null, color: 'white' } } });
    t.time.advance(startsAt! - t.time.now() - 1_000);
    const again = t.services.friends.invitesOf('1')[0]?.id ?? (await c.api.friends.invite({ to: '1', setup: invite.setup })).id;
    const { sessionId } = await a.api.friends.accept({ id: again });
    t.time.advance(30_000);
    const pairings = () => t.services.tournaments.view(id, null).pairings;
    expect(pairings()).toEqual([]);
    await a.api.sessions.command({ id: sessionId, rev: t.services.sessions.view(sessionId, null).rev, command: { type: 'abort' } });
    t.time.advance(15_000);
    expect(pairings()).toHaveLength(1);
    const ids = [pairings()[0]!.white.id, pairings()[0]!.black!.id].sort();
    expect(ids).not.toEqual(['1', '2']);
    void b;
  });

  it('refuses suspended players and drops them from it', async () => {
    const a = await arrive('1');
    const maintainer = t.signIn('99', 'boss');
    const { id } = arena(a);
    await a.api.tournaments.join({ id });
    await maintainer.api.maintain.suspend({ userId: '1', days: 7, reason: 'engine' });
    expect(arena(a)).toMatchObject({ playerCount: 0, joined: false });
    await expect(a.api.tournaments.join({ id })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('messages whoever asked, once, shortly before it starts', async () => {
    const sent: { to: string; content: string }[] = [];
    vi.spyOn(t.base.discord, 'sendDirectMessage').mockImplementation(async (to, message) => {
      sent.push({ to, content: message.content ?? '' });
      return to === '2' && sent.length > 2 ? null : { id: 'm' };
    });
    const [a, b] = [await arrive('1'), await arrive('2')];
    const remind = (p: Player, on: boolean) => p.api.hub.setReminder({ kind: 'arena', on });
    for (const p of [a, b]) expect(await remind(p, true)).toEqual({ arena: true, opponent: false });
    // Off and on again sends no second hello.
    for (const on of [false, true]) expect(await remind(b, on)).toMatchObject({ arena: on });
    expect(sent).toHaveLength(2);
    t.time.advance(arena(a).startsAt! - ARENA_REMIND_BEFORE_MS - t.time.now());
    await t.services.openArena.idle();
    expect(sent.slice(2).map((m) => m.to)).toEqual(['1', '2']);
    expect(sent[2]!.content).toContain('starts in 15 minutes');
    // Bob closed his messages: no more tries, and it shows as off.
    expect(await b.api.hub.reminders()).toMatchObject({ arena: false });
    await t.restart();
    await t.services.openArena.idle();
    expect(sent).toHaveLength(4);
    await remind(a, false);
    expect(await a.api.hub.reminders()).toMatchObject({ arena: false });
  });
});
