import { START_FEN } from '@rok/rules';
import type { PublicUser } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { modes } from '../modes';
import { RECONNECT_GRACE_MS } from './service';
import { createLiveTestContext, type LiveTestContext, tick } from './testing';
import { CommandRejected, type Mode, type TaskContext } from './types';

interface PingState {
  pokes: number;
  replies: { n: number; move: string | null }[];
  notes: number;
  present: readonly string[];
  over: boolean;
}

type PingCommand = { type: 'poke' } | { type: 'note' } | { type: 'end' } | { type: 'reply'; n: number; move: string | null };

interface PingConfig {
  useEngine: boolean;
}

interface Pending {
  n: number;
  signal: AbortSignal;
  resolve(): void;
}

/** Tasks the fake mode started, in order; each waits until the test resolves it. */
let pending: Pending[] = [];

function reply(ctx: TaskContext, n: number, useEngine: boolean): Promise<PingCommand> {
  if (useEngine) return ctx.engine.chooseMove(START_FEN, 1, { signal: ctx.signal }).then((move) => ({ type: 'reply', n, move }));
  const { promise, resolve } = Promise.withResolvers<PingCommand>();
  pending.push({ n, signal: ctx.signal, resolve: () => resolve({ type: 'reply', n, move: null }) });
  return promise;
}

/** A tiny mode where every poke owes a server reply (a task), and presence is mirrored into the state. */
const pingMode: Mode<PingConfig, PingState & { useEngine: boolean }, PingCommand, PingState> = {
  id: 'ping',
  configSchema: z.object({ useEngine: z.boolean() }),
  commandSchema: z.discriminatedUnion('type', [
    z.object({ type: z.literal('poke') }),
    z.object({ type: z.literal('note') }),
    z.object({ type: z.literal('end') }),
    z.object({ type: z.literal('reply'), n: z.number(), move: z.string().nullable() }),
  ]),
  seats: () => ['a', 'b'].map((id) => ({ id, team: id, role: 'player', label: id, clock: id })),
  minOccupied: () => 1,
  clocks: () => null,
  init: (config, _occupied, ctx) => ({
    pokes: 0,
    replies: [],
    notes: 0,
    present: ctx.connectedSeats ?? [],
    over: false,
    useEngine: config.useEngine,
  }),
  ignoresRev: () => true,
  apply(state, actor, command) {
    if (command.type === 'reply') {
      if (!actor.system) throw new CommandRejected('not_your_turn', 'Only the server replies');
      return { state: { ...state, replies: [...state.replies, { n: command.n, move: command.move }] } };
    }
    if (actor.system) throw new CommandRejected('illegal', 'The server only replies');
    if (command.type === 'poke') return { state: { ...state, pokes: state.pokes + 1 } };
    if (command.type === 'note') return { state: { ...state, notes: state.notes + 1 } };
    return { state: { ...state, over: true } };
  },
  task(state) {
    if (state.over || state.replies.length >= state.pokes) return null;
    const n = state.pokes;
    return { key: `reply:${n}`, run: (ctx) => reply(ctx, n, state.useEngine) };
  },
  onPresence(state, ctx) {
    const present = ctx.connectedSeats ?? [];
    return present.join() === state.present.join() ? null : { state: { ...state, present } };
  },
  runningClocks: () => [],
  onFlag: (state) => ({ state }),
  onAbandon: (state) => ({ state: { ...state, over: true } }),
  result: (state) => (state.over ? { kind: 'win', winners: ['a'], reason: 'declared' } : null),
  view: ({ pokes, replies, notes, present, over }) => ({ pokes, replies, notes, present, over }),
};

let t: LiveTestContext;

beforeEach(async () => {
  pending = [];
  t = await createLiveTestContext({ modes: { ...modes, ping: pingMode } });
});

afterEach(() => t.close());

function start(players: PublicUser[], useEngine = false): string {
  return t.services.sessions.startMatch({
    mode: 'ping',
    config: { useEngine },
    players,
    roomId: null,
    guildId: null,
    origin: { kind: 'table' },
  });
}

const game = (id: string) => t.services.sessions.view(id, null).game as unknown as PingState;
const send = (user: PublicUser, id: string, command: PingCommand) => t.services.sessions.command(user, id, 0, command);

describe('mode tasks', () => {
  it('runs a task after the change that calls for it and applies its command as the server', async () => {
    const alice = t.signIn('1', 'alice');
    const id = start([alice.user]);
    const { views } = await alice.watch(id);
    send(alice.user, id, { type: 'poke' });
    await views.next();
    expect(pending.map((p) => p.n)).toEqual([1]);
    const rev = t.services.sessions.view(id, null).rev;

    pending[0]?.resolve();
    const after = await views.next();
    expect((after.game as unknown as PingState).replies).toEqual([{ n: 1, move: null }]);
    expect(after.rev).toBe(rev + 1);
  });

  it('never lets a player send the command a task would', () => {
    const alice = t.signIn('1', 'alice');
    const id = start([alice.user]);
    expect(() => send(alice.user, id, { type: 'reply', n: 0, move: null })).toThrow('Only the server replies');
  });

  it('starts a key once: unrelated changes keep the running task', async () => {
    const alice = t.signIn('1', 'alice');
    const id = start([alice.user]);
    send(alice.user, id, { type: 'poke' });
    send(alice.user, id, { type: 'note' });
    send(alice.user, id, { type: 'note' });
    expect(pending).toHaveLength(1);
    expect(pending[0]?.signal.aborted).toBe(false);
    pending[0]?.resolve();
    await tick();
    expect(game(id).replies).toEqual([{ n: 1, move: null }]);
  });

  it('aborts a task whose key changed and drops its late result', async () => {
    const alice = t.signIn('1', 'alice');
    const id = start([alice.user]);
    send(alice.user, id, { type: 'poke' });
    send(alice.user, id, { type: 'poke' });
    expect(pending.map((p) => [p.n, p.signal.aborted])).toEqual([
      [1, true],
      [2, false],
    ]);
    pending[0]?.resolve();
    await tick();
    expect(game(id).replies).toEqual([]);
    pending[1]?.resolve();
    await tick();
    expect(game(id).replies).toEqual([{ n: 2, move: null }]);
  });

  it('aborts the task when the game ends', async () => {
    const alice = t.signIn('1', 'alice');
    const id = start([alice.user]);
    send(alice.user, id, { type: 'poke' });
    send(alice.user, id, { type: 'end' });
    expect(pending[0]?.signal.aborted).toBe(true);
    pending[0]?.resolve();
    await tick();
    expect(t.services.sessions.view(id, null)).toMatchObject({ status: 'finished', game: { replies: [] } });
  });

  it('restarts an unfinished task after a server restart', async () => {
    const alice = t.signIn('1', 'alice');
    const id = start([alice.user]);
    send(alice.user, id, { type: 'poke' });
    await t.restart(5_000);
    // The task waits out the reconnect grace like everything else in the game.
    t.time.advance(RECONNECT_GRACE_MS);
    expect(pending.map((p) => [p.n, p.signal.aborted])).toEqual([
      [1, true],
      [1, false],
    ]);
    pending[1]?.resolve();
    await tick();
    expect(game(id).replies).toEqual([{ n: 1, move: null }]);
  });

  it('gives tasks the server engine', async () => {
    const alice = t.signIn('1', 'alice');
    const id = start([alice.user], true);
    send(alice.user, id, { type: 'poke' });
    await tick();
    expect(game(id).replies).toEqual([{ n: 1, move: expect.stringMatching(/^[a-h][1-8][a-h][1-8]$/) }]);
  });
});

describe('mode presence', () => {
  it('tells the mode which seats have the game open, in commands and on every connect or disconnect', async () => {
    const alice = t.signIn('1', 'alice');
    const bob = t.signIn('2', 'bob');
    const id = start([alice.user, bob.user]);
    expect(game(id).present).toEqual([]);

    const aliceWatch = await alice.watch(id);
    expect(game(id).present).toEqual(['a']);
    const bobWatch = await bob.watch(id);
    expect(game(id).present).toEqual(['a', 'b']);
    await aliceWatch.close();
    expect(game(id).present).toEqual(['b']);
    await bobWatch.close();
  });
});
