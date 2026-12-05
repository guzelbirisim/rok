import type { ModeSetup, ServerEvent } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { modes } from '../modes';
import { createLiveTestContext, type LiveTestContext, type Player, type TrioConfig, trioMode } from '../sessions/testing';
import { feed } from '../testing';
import { createCallerFactory } from '../trpc/init';
import { appRouter } from '../trpc/router';
import { handleDrainRequest } from './deploy';
import { startMetricsServer } from './metrics';

let t: LiveTestContext;

beforeEach(async () => {
  t = await createLiveTestContext({ modes: { ...modes, trio: trioMode } });
});

afterEach(() => t.close());

const untimed: TrioConfig = { seconds: null, incrementSeconds: 0 };
const deploy = () => t.services.deploy;
const iso = (ms: number) => new Date(ms).toISOString();
const unavailable = expect.objectContaining({ code: 'SERVICE_UNAVAILABLE' });
const drainRequest = (query: string, body = '') =>
  handleDrainRequest(
    deploy(),
    () => t.services.sessions.liveSessions().filter((s) => s.status === 'active').length,
    new URLSearchParams(query),
    body,
  );

function startGame(players: Player[], origin: 'table' | 'tournament' = 'table'): string {
  return t.services.sessions.startMatch({
    mode: 'trio',
    config: untimed,
    players: players.map((p) => p.user),
    roomId: null,
    guildId: null,
    origin: origin === 'tournament' ? { kind: 'tournament', tournamentId: 'tour1' } : { kind: 'table' },
  });
}

describe('drain state', () => {
  it('starts for 20 minutes by default, caps at 30, and a repeat only moves the end', () => {
    const start = t.time.now();
    deploy().drain();
    expect(deploy().draining).toEqual({ until: iso(start + 20 * 60_000) });
    t.time.advance(60_000);
    deploy().drain(45);
    expect(deploy().draining).toEqual({ until: iso(start + 60_000 + 30 * 60_000) });
  });

  it('ends by itself when it expires, and off ends it early', () => {
    deploy().drain(5);
    t.time.advance(5 * 60_000 - 1);
    expect(deploy().draining).not.toBeNull();
    t.time.advance(1);
    expect(deploy().draining).toBeNull();
    deploy().drain(5);
    deploy().undrain();
    expect(deploy().draining).toBeNull();
    // A stale expiry timer doesn't end a later drain.
    deploy().drain(10);
    t.time.advance(5 * 60_000);
    expect(deploy().draining).not.toBeNull();
  });
});

describe('POST /drain', () => {
  it('reads minutes from the query or a JSON body, and off=1 cancels', () => {
    const start = t.time.now();
    expect(drainRequest('minutes=10')).toEqual({ status: 200, body: { draining: true, until: iso(start + 10 * 60_000), liveSessions: 0 } });
    expect(drainRequest('', '{"minutes": 2}').body).toMatchObject({ until: iso(start + 2 * 60_000) });
    expect(drainRequest('off=1')).toEqual({ status: 200, body: { draining: false, until: null, liveSessions: 0 } });
    expect(drainRequest('off=1').body).toMatchObject({ draining: false });
  });

  it('refuses nonsense without changing anything', () => {
    expect(drainRequest('minutes=soon').status).toBe(400);
    expect(drainRequest('minutes=0').status).toBe(400);
    expect(drainRequest('', 'not json').status).toBe(400);
    expect(deploy().draining).toBeNull();
  });

  it('counts the games still running', () => {
    startGame([t.signIn('1'), t.signIn('2')]);
    expect(drainRequest('').body).toMatchObject({ draining: true, liveSessions: 1 });
  });

  it('is served on the metrics port', async () => {
    const server = await startMetricsServer(0, { '/drain': (query, body) => drainRequest(query.toString(), body) });
    try {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      const res = await fetch(`http://127.0.0.1:${port}/drain?minutes=3`, { method: 'POST' });
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ draining: true, liveSessions: 0 });
      expect((await fetch(`http://127.0.0.1:${port}/drain`)).status).toBe(404);
    } finally {
      server.close();
    }
  });
});

describe('while draining', () => {
  it('refuses new tables, starts, challenges and rematches, but running games go on', async () => {
    const [ann, bo] = [t.signIn('1', 'ann'), t.signIn('2', 'bo')];
    await ann.join();
    await bo.join();
    const room = t.services.rooms.get('w:room1')!;
    const table = t.services.sessions.createTable(ann.user, room, 'trio', untimed);
    await bo.api.sessions.sit({ id: table, seatId: 'b' });
    await bo.api.sessions.ready({ id: table, ready: true });
    const running = startGame([t.signIn('3'), t.signIn('4')]);
    deploy().drain();

    expect(() => t.services.sessions.createTable(bo.user, room, 'trio', untimed)).toThrow(unavailable);
    await expect(ann.api.sessions.start({ id: table })).rejects.toThrow(unavailable);
    const setup = { mode: 'standard', config: {} } as unknown as ModeSetup;
    expect(() => t.services.lobby.challenge(ann.user, room, null, setup)).toThrow(unavailable);
    expect(() => startGame([t.signIn('5'), t.signIn('6')])).toThrow(unavailable);
    t.services.sessions.command(t.signIn('3').user, running, t.services.sessions.view(running, null).rev, { type: 'pass' });

    deploy().undrain();
    await ann.api.sessions.start({ id: table });
    expect(t.services.sessions.view(table, null).status).toBe('active');
  });

  it('still starts tournament games, which belong to an event already running', () => {
    deploy().drain();
    expect(t.services.sessions.view(startGame([t.signIn('1'), t.signIn('2')], 'tournament'), null).status).toBe('active');
  });

  it('shows the drain in every room snapshot', async () => {
    const ann = t.signIn('1', 'ann');
    const { snapshots } = await ann.join();
    expect(t.services.rooms.snapshot('w:room1')?.server).toEqual({ version: 'test', draining: null });
    deploy().drain(1);
    expect((await snapshots.next()).server.draining).toEqual({ until: iso(t.time.now() + 60_000) });
  });
});

describe('server.watch', () => {
  it('says hello on connect, then sends drain changes and the restart', async () => {
    const controller = new AbortController();
    const caller = createCallerFactory(appRouter)({ user: null, services: t.services }, { signal: controller.signal });
    const events = feed<ServerEvent>(await caller.server.watch());
    try {
      expect(await events.next()).toEqual({ type: 'server.hello', server: { version: 'test', draining: null } });
      deploy().drain(1);
      expect(await events.next()).toEqual({ type: 'server.drain', draining: { until: iso(t.time.now() + 60_000) } });
      deploy().markUpdating();
      expect(await events.next()).toEqual({ type: 'server.updating' });
    } finally {
      controller.abort();
    }
  });
});
