import type { SearchResult } from '@chessdc/rules';
import type { SessionView, VoteCommand, VoteConfig, VoteView } from '@chessdc/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { EngineBusyError } from '../../engine/engine';
import { FakeEngine } from '../../engine/testing';
import { createLiveTestContext, type LiveTestContext, type Player, ROOM, tick } from '../../sessions/testing';
import { type Actor, CommandRejected, type ModeContext, SYSTEM_ACTOR } from '../../sessions/types';
import { voteMode as mode, type VoteState } from './mode';

const NOW = 1_000;
const ctx: ModeContext = { now: NOW, random: () => 0 };
const seat = (id: string): Actor => ({ userId: id, seatIds: [id] });
const [w1, w2, w3, b1, b2] = ['white-1', 'white-2', 'white-3', 'black-1', 'black-2'].map(seat) as [Actor, Actor, Actor, Actor, Actor];

const teams: VoteConfig = { opponent: 'team', engineLevel: 3, voteSeconds: 30 };
const vsComputer: VoteConfig = { opponent: 'computer', engineLevel: 5, voteSeconds: 30 };

const fresh = (config = teams) => mode.init(config, ['white-1', 'white-2', 'white-3', 'black-1', 'black-2'], ctx);

function cast(state: VoteState, actor: Actor, choice: string, context = ctx): VoteState {
  return mode.apply(state, actor, { type: 'vote', choice, ply: state.moves.length }, context).state;
}

function rejection(fn: () => unknown): { reason: string; message: string } {
  try {
    fn();
  } catch (err) {
    if (err instanceof CommandRejected) return { reason: err.reason, message: err.message };
    throw err;
  }
  throw new Error('Expected the command to be rejected');
}

const close = (state: VoteState) => mode.onDeadline?.(state, { ...ctx, now: state.deadlineAt ?? NOW }).state ?? state;

describe('vote chess rules', () => {
  it('opens a timed vote for the side to move and plays the most voted move when it closes', () => {
    const start = fresh();
    expect(mode.deadline?.(start)).toBe(NOW + 30_000);
    const voted = cast(cast(cast(start, w1, 'e2e4'), w2, 'd2d4'), w3, 'd2d4', { ...ctx, connectedSeats: [] });
    expect(mode.view(voted, w1).tally).toEqual([
      { choice: 'd2d4', votes: 2 },
      { choice: 'e2e4', votes: 1 },
    ]);
    const after = close(voted);
    expect(mode.view(after, null).moves).toEqual([{ uci: 'd2d4', san: 'd4', by: 'vote', votes: 2 }]);
    expect(mode.deadline?.(after)).toBe(NOW + 60_000);
    expect(mode.view(after, b1)).toMatchObject({ phase: 'voting', turn: 'black', voteCount: 0, tally: [] });
  });

  it('breaks ties by the earliest standing vote, and a changed vote counts from when it changed', () => {
    const tie = cast(cast(fresh(), w1, 'e2e4'), w2, 'd2d4', { ...ctx, connectedSeats: [] });
    expect(close(tie).moves).toEqual(['e2e4']);
    const changed = cast(tie, w1, 'g1f3', { ...ctx, connectedSeats: [] });
    expect(mode.view(changed, w1)).toMatchObject({ myVote: 'g1f3', voteCount: 2 });
    expect(close(changed).moves).toEqual(['d2d4']);
  });

  it('closes early once every connected member has voted', () => {
    const online = { ...ctx, connectedSeats: ['white-1', 'white-2', 'black-1'] };
    const one = cast(fresh(), w1, 'e2e4', online);
    expect(one.moves).toEqual([]);
    expect(cast(one, w2, 'e2e4', online).moves).toEqual(['e2e4']);
    // Unit contexts without presence treat every member as connected.
    expect(cast(cast(one, w2, 'd2d4'), w3, 'd2d4').moves).toEqual(['d2d4']);
  });

  it('closes early when the last member who has not voted disconnects', () => {
    const voted = cast(cast(fresh(), w1, 'e2e4', { ...ctx, connectedSeats: [] }), w2, 'e2e4', { ...ctx, connectedSeats: [] });
    expect(mode.onPresence?.(voted, { ...ctx, connectedSeats: ['white-1', 'white-2', 'white-3'] })).toBeNull();
    expect(mode.onPresence?.(voted, { ...ctx, connectedSeats: ['white-1', 'white-2'] })?.state.moves).toEqual(['e2e4']);
  });

  it('plays a random legal move when nobody voted, and says so', () => {
    const after = mode.onDeadline?.(fresh(), { ...ctx, random: () => 0.999 }).state;
    expect(after?.moves).toHaveLength(1);
    expect(mode.view(after!, null).moves[0]).toMatchObject({ by: 'random', votes: 0 });
  });

  it('shows tallies and voters only to the voting team', () => {
    const voted = cast(fresh(), w1, 'e2e4', { ...ctx, connectedSeats: [] });
    expect(mode.view(voted, w2)).toMatchObject({ voteCount: 1, voted: ['white-1'], myVote: null, you: 'white' });
    expect(mode.view(voted, w2).legalMoves).toHaveLength(20);
    for (const viewer of [b1, null]) {
      expect(mode.view(voted, viewer)).toMatchObject({
        phase: 'voting',
        voteCount: 1,
        tally: null,
        voted: null,
        myVote: null,
        legalMoves: [],
      });
    }
  });

  it('refuses the other team, stale and illegal votes, and computer moves from players', () => {
    const start = fresh();
    expect(rejection(() => cast(start, b1, 'e7e5')).message).toBe("It's the other side's turn");
    expect(rejection(() => cast(start, seat('x'), 'e2e4')).message).toBe("You're not playing in this game");
    expect(rejection(() => cast(start, w1, 'e2e5')).reason).toBe('illegal');
    expect(rejection(() => mode.apply(start, w1, { type: 'vote', choice: 'e2e4', ply: 3 }, ctx)).reason).toBe('stale');
    const computer = mode.init(vsComputer, ['white-1'], ctx);
    expect(rejection(() => mode.apply(computer, w1, { type: 'computer', uci: 'e7e5', ply: 1 } as unknown as VoteCommand, ctx)).reason).toBe(
      'not_your_turn',
    );
  });

  it('resigns for the team when resigning gets the most votes', () => {
    const black = close(cast(fresh(), w1, 'e2e4', { ...ctx, connectedSeats: [] }));
    const resigned = cast(cast(black, b1, 'resign', { ...ctx, connectedSeats: [] }), b2, 'resign');
    expect(mode.result(resigned)).toEqual({ kind: 'win', winners: ['white'], reason: 'resign' });
  });

  it('forfeits when every member of a team has left, after both sides moved', () => {
    const played = close(close(fresh()));
    const one = mode.onAbandon(played, 'black-1', ctx).state;
    expect(mode.result(one)).toBeNull();
    expect(mode.result(mode.onAbandon(one, 'black-2', ctx).state)).toEqual({ kind: 'win', winners: ['white'], reason: 'abandoned' });
    expect(mode.result(mode.onAbandon(mode.onAbandon(fresh(), 'black-1', ctx).state, 'black-2', ctx).state)).toMatchObject({
      kind: 'aborted',
    });
  });

  it('applies the computer reply only from the server, and gives the team the next vote', () => {
    const start = mode.init(vsComputer, ['white-1'], ctx);
    const thinking = cast(start, w1, 'e2e4');
    expect(mode.view(thinking, w1)).toMatchObject({ phase: 'thinking', deadlineAt: null, computer: 'black' });
    expect(mode.task?.(thinking)?.key).toBe('computer:1');
    const replied = mode.apply(thinking, SYSTEM_ACTOR, { type: 'computer', uci: 'e7e5', ply: 1 } as never, { ...ctx, now: 5_000 }).state;
    expect(mode.view(replied, w1)).toMatchObject({
      phase: 'voting',
      deadlineAt: 35_000,
      moves: [{ uci: 'e2e4' }, { uci: 'e7e5', by: 'computer' }],
    });
    expect(mode.task?.(replied)).toBeNull();
  });
});

// ---------- live sessions ----------

let t: LiveTestContext;

afterEach(() => t?.close());

function board(view: SessionView): VoteView {
  if (view.mode !== 'vote' || !view.game) throw new Error('No vote game in this view');
  return view.game;
}

const current = (id: string) => t.services.sessions.view(id, null);

function send(player: Player, id: string, command: VoteCommand) {
  return player.api.sessions.command({ id, rev: current(id).rev, command });
}

/** A table with `seats` taken in order by new players; started, everyone watching. */
async function startTable(config: VoteConfig, seats: string[]) {
  const players = seats.map((_, i) => t.signIn(String(i + 1), `p${i + 1}`));
  for (const p of players) await p.join();
  const [host, ...rest] = players;
  const { id } = await host!.api.sessions.create({ room: ROOM, setup: { mode: 'vote', config }, seatId: seats[0] });
  for (const [i, p] of rest.entries()) {
    await p.api.sessions.sit({ id, seatId: seats[i + 1]! });
    await p.api.sessions.ready({ id, ready: true });
  }
  await host!.api.sessions.start({ id });
  for (const p of players) await p.watch(id);
  return { players, id };
}

/** Scripted engine replies by ply. */
function scripted(replies: Record<number, string>): FakeEngine {
  return new FakeEngine((req): SearchResult => {
    const uci = replies[req.moves?.length ?? 0] ?? null;
    return { bestmove: uci, lines: uci ? [{ depth: 1, multipv: 1, score: { cp: 0 }, pv: [uci], nodes: null }] : [] };
  });
}

describe('vote chess sessions', () => {
  it('plays two teams to checkmate, closing each vote once everyone voted, and records both teams', async () => {
    t = await createLiveTestContext();
    const { players, id } = await startTable(teams, ['white-1', 'white-2', 'black-1', 'black-2']);
    const [a, b, c, d] = players as [Player, Player, Player, Player];
    const script: [Player[], string][] = [
      [[a, b], 'f2f3'],
      [[c, d], 'e7e5'],
      [[a, b], 'g2g4'],
      [[c, d], 'd8h4'],
    ];
    for (const [voters, uci] of script) {
      const ply = board(current(id)).moves.length;
      for (const p of voters) await send(p, id, { type: 'vote', choice: uci, ply });
    }
    const end = current(id);
    expect(end).toMatchObject({ status: 'finished', result: { kind: 'win', winners: ['black'], reason: 'checkmate' } });
    expect(t.services.games.get(end.gameIds[0]!)).toMatchObject({
      mode: 'vote',
      moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'],
      result: '0-1',
      white: { kind: 'team', name: 'Team White', members: [a.user, b.user] },
      black: { kind: 'team', name: 'Team Black', members: [c.user, d.user] },
    });
  });

  it('keeps the vote open for a member still deciding, then closes it on time with the leader', async () => {
    t = await createLiveTestContext();
    const { players, id } = await startTable(teams, ['white-1', 'white-2', 'black-1']);
    await send(players[0]!, id, { type: 'vote', choice: 'e2e4', ply: 0 });
    t.time.advance(29_999);
    expect(board(current(id)).moves).toEqual([]);
    t.time.advance(1);
    expect(board(current(id)).moves).toEqual([{ uci: 'e2e4', san: 'e4', by: 'vote', votes: 1 }]);
    t.time.advance(30_000);
    expect(board(current(id)).moves[1]).toMatchObject({ by: 'random', votes: 0 });
  });

  it('plays three people against the computer, whose replies never block the session', async () => {
    t = await createLiveTestContext({ engine: scripted({ 1: 'e7e5', 3: 'd8h4' }) });
    const { players, id } = await startTable(vsComputer, ['white-1', 'white-2', 'white-3']);
    for (const uci of ['f2f3', 'g2g4']) {
      const ply = board(current(id)).moves.length;
      let view: SessionView | undefined;
      for (const p of players) view = await send(p, id, { type: 'vote', choice: uci, ply });
      // The vote closed and the command answered before the engine replied.
      expect(view && board(view).phase).toBe('thinking');
      await tick();
    }
    const end = current(id);
    expect(end).toMatchObject({ status: 'finished', result: { kind: 'win', winners: ['black'], reason: 'checkmate' } });
    expect(board(end).moves.map((m) => [m.uci, m.by])).toEqual([
      ['f2f3', 'vote'],
      ['e7e5', 'computer'],
      ['g2g4', 'vote'],
      ['d8h4', 'computer'],
    ]);
    expect(t.services.games.get(end.gameIds[0]!)).toMatchObject({
      white: { kind: 'team', members: players.map((p) => p.user) },
      black: { kind: 'ai', level: 5 },
    });
  });
});

describe('vote chess review fixes', () => {
  it('hides live ballots from a member who left, while their teammates still see them', () => {
    const voted = cast(fresh(), w1, 'e2e4', { ...ctx, connectedSeats: [] });
    const left = mode.onAbandon(voted, 'white-2', ctx).state;
    expect(mode.view(left, w2)).toMatchObject({ you: 'white', tally: null, voted: null, myVote: null, legalMoves: [] });
    expect(mode.view(left, w3).tally).toEqual([{ choice: 'e2e4', votes: 1 }]);
  });

  it('needs a player on each team against a team, and anyone against the computer', () => {
    expect(mode.startProblem?.(teams, ['white-1', 'white-2'])).toBe('Team Black needs a player');
    expect(mode.startProblem?.(teams, ['black-1', 'black-2'])).toBe('Team White needs a player');
    expect(mode.startProblem?.(teams, ['white-1', 'black-3'])).toBeNull();
    expect(mode.startProblem?.(vsComputer, ['white-1'])).toBeNull();
  });

  it('ends a game against the computer once its only player is gone', () => {
    const solo = mode.init(vsComputer, ['white-1'], ctx);
    expect(mode.result(mode.onAbandon(solo, 'white-1', ctx).state)).toMatchObject({ kind: 'aborted' });
    const replied = mode.apply(cast(solo, w1, 'e2e4'), SYSTEM_ACTOR, { type: 'computer', uci: 'e7e5', ply: 1 } as never, ctx).state;
    expect(mode.result(mode.onAbandon(replied, 'white-1', ctx).state)).toEqual({ kind: 'win', winners: ['black'], reason: 'abandoned' });
  });

  it('keeps the Start control and the server in step when a team is empty', async () => {
    t = await createLiveTestContext();
    const ann = t.signIn('1', 'ann');
    const ben = t.signIn('2', 'ben');
    await ann.join();
    await ben.join();
    const { id } = await ann.api.sessions.create({ room: ROOM, setup: { mode: 'vote', config: teams } });
    await ben.api.sessions.sit({ id, seatId: 'white-2' });
    await ben.api.sessions.ready({ id, ready: true });
    expect(current(id).startProblem).toBe('Team Black needs a player');
    await expect(ann.api.sessions.start({ id })).rejects.toMatchObject({ code: 'CONFLICT', message: 'Team Black needs a player' });
    await ben.api.sessions.sit({ id, seatId: 'black-1' });
    await ben.api.sessions.ready({ id, ready: true });
    expect(current(id).startProblem).toBeNull();
    await ann.api.sessions.start({ id });
    expect(current(id).status).toBe('active');
  });
});

describe('vote chess when nobody is around', () => {
  it('gives the computer the game when its players went idle after both sides moved, and calls off the rest', () => {
    const solo = mode.init(vsComputer, ['white-1'], ctx);
    expect(mode.result(mode.onIdle?.(solo, ctx).state ?? solo)).toMatchObject({ kind: 'aborted' });
    const replied = mode.apply(cast(solo, w1, 'e2e4'), SYSTEM_ACTOR, { type: 'computer', uci: 'e7e5', ply: 1 } as never, ctx).state;
    expect(mode.result(mode.onIdle?.(replied, ctx).state ?? replied)).toEqual({ kind: 'win', winners: ['black'], reason: 'abandoned' });
    const teamsPlayed = close(close(fresh()));
    expect(mode.result(mode.onIdle?.(teamsPlayed, ctx).state ?? teamsPlayed)).toMatchObject({ kind: 'aborted' });
  });

  it('stops offering votes once the game is adjudicated', () => {
    const over = mode.onAdjudicate?.(fresh(), { kind: 'win', winners: ['white'], reason: 'forfeit' }, ctx) ?? fresh();
    expect(mode.view(over, w1)).toMatchObject({ phase: 'over', legalMoves: [], deadlineAt: null });
    expect(mode.deadline?.(over)).toBeNull();
  });
});

describe('vote chess computer replies', () => {
  const thinking = () => cast(mode.init(vsComputer, ['white-1'], ctx), w1, 'e2e4');

  it('queues as its own session and retries while the engine is busy', async () => {
    const owners: (string | undefined)[] = [];
    let busy = true;
    const engine = new FakeEngine();
    engine.chooseMove = async (_fen, _level, options = {}) => {
      owners.push(options.owner);
      if (busy) {
        busy = false;
        throw new EngineBusyError();
      }
      return 'e7e5';
    };
    const command = await mode.task?.(thinking())?.run({ engine, signal: new AbortController().signal, sessionId: 's1' });
    expect(command).toEqual({ type: 'computer', uci: 'e7e5', ply: 1 });
    expect(owners).toEqual(['session:s1', 'session:s1']);
  });

  it('plays a random move instead of crashing when the engine breaks', async () => {
    const engine = new FakeEngine();
    engine.chooseMove = async () => {
      throw new Error('worker died');
    };
    const command = await mode.task?.(thinking())?.run({ engine, signal: new AbortController().signal, sessionId: 's1' });
    expect(command).toEqual({ type: 'computer', uci: null, ply: 1 });
  });
});
