import type { AchievementId, SessionResult } from '@rok/shared';
import { SCHOOL } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { modes } from '../../modes';
import { gameSessions } from '../../sessions/schema';
import type { SessionFinishedEvent } from '../../sessions/service';
import type { AnyMode } from '../../sessions/types';
import { createTestContext, type TestContext } from '../../testing';
import { dailyAttempts } from '../daily/schema';
import { type PlayedSession, sessionFacts } from './facts';

const win = (team: string): SessionResult => ({ kind: 'win', winners: [team], reason: 'checkmate' });
const DRAW: SessionResult = { kind: 'draw', winners: [], reason: 'agreement' };

/** The mode's seat specs (they don't depend on the config). */
const seatsOf = (mode: keyof typeof modes) => (modes[mode] as AnyMode).seats({});

/** Seats of `mode` in order, filled with these user ids (null = empty). */
function seated(mode: keyof typeof modes, userIds: (string | null)[]) {
  return seatsOf(mode).map((spec, i) => ({ seatId: spec.id, team: spec.team, userId: userIds[i] ?? null }));
}

function played(
  mode: keyof typeof modes,
  userIds: (string | null)[],
  result: SessionResult,
  roomId: string | null = 'w:room',
): PlayedSession {
  return { mode, roomId, result, seats: seated(mode, userIds).map((s) => ({ team: s.team, user: s.userId ? { id: s.userId } : null })) };
}

describe('sessionFacts', () => {
  it('counts a win for the winning team only, and nothing for an aborted game or a game you sat out', () => {
    const game = played('standard', ['a', 'b'], win('white'));
    expect(sessionFacts(game, 'a')).toMatchObject({ won: true, family: 'standard', team: false, discord: false });
    expect(sessionFacts(game, 'b')?.won).toBe(false);
    expect(sessionFacts(game, 'c')).toBeNull();
    expect(sessionFacts(played('standard', ['a', 'b'], { kind: 'aborted', winners: [], reason: 'aborted' }), 'a')).toBeNull();
  });

  it('knows team games: a teammate counts, two seats of one team played alone do not', () => {
    const [first, second] = seatsOf('bughouse').filter((s, _, all) => s.team === all[0]?.team);
    expect(first && second).toBeTruthy();
    const teamOf = (ids: Record<string, string>): PlayedSession => ({
      mode: 'bughouse',
      roomId: null,
      result: DRAW,
      seats: seatsOf('bughouse').map((s) => ({ team: s.team, user: ids[s.id] ? { id: ids[s.id]! } : null })),
    });
    const others = seatsOf('bughouse').filter((s) => s.team !== first!.team);
    const rest = Object.fromEntries(others.map((s, i) => [s.id, `o${i}`]));
    expect(sessionFacts(teamOf({ [first!.id]: 'a', [second!.id]: 'b', ...rest }), 'a')?.team).toBe(true);
    expect(sessionFacts(teamOf({ [first!.id]: 'a', [second!.id]: 'a', ...rest }), 'a')?.team).toBe(false);
  });

  it('survives Chaos with a win or a draw, plays with friends only in a Discord room, and hosts simuls', () => {
    expect(sessionFacts(played('chaos', ['a', 'b'], DRAW), 'a')?.chaosSurvived).toBe(true);
    const chaosLoss = played('chaos', ['a', 'b'], win(seatsOf('chaos')[1]!.team));
    expect(sessionFacts(chaosLoss, 'a')?.chaosSurvived).toBe(false);
    expect(sessionFacts(played('chaosffa', ['a', 'b', 'c'], DRAW), 'a')).toMatchObject({ chaosSurvived: true, family: 'chaos' });
    expect(sessionFacts(played('standard', ['a', 'b'], DRAW, 'd:inst'), 'a')?.discord).toBe(true);
    expect(sessionFacts(played('standard', ['a', 'a'], DRAW, 'd:inst'), 'a')?.discord).toBe(false);
    const simul = played('simul', ['a', 'b', 'c'], DRAW);
    expect(sessionFacts(simul, 'a')?.simulHost).toBe(true);
    expect(sessionFacts(simul, 'b')?.simulHost).toBe(false);
  });
});

describe('AchievementsService', () => {
  let t: TestContext;
  beforeEach(async () => {
    t = await createTestContext();
  });
  afterEach(() => t.close());

  let n = 0;
  /** Stores a finished session the way the session engine does. */
  function storeSession(mode: keyof typeof modes, userIds: (string | null)[], result: SessionResult, endedAt = Date.now() - 60_000) {
    const seats = seated(mode, userIds);
    t.services.db
      .insert(gameSessions)
      .values({
        id: `s${++n}`,
        mode,
        status: result.kind === 'aborted' ? 'aborted' : 'finished',
        roomId: 'w:room',
        guildId: null,
        hostId: null,
        origin: { kind: 'table' },
        config: {},
        seats: seats.map((s) => ({
          seatId: s.seatId,
          user: s.userId ? { id: s.userId, name: s.userId, avatarUrl: '' } : null,
          ready: true,
        })),
        state: {},
        rev: 1,
        abandoned: [],
        result,
        rematch: { requestedBy: [], left: [], nextSessionId: null },
        gameIds: [],
        createdAt: endedAt - 1000,
        startedAt: endedAt - 1000,
        endedAt,
        updatedAt: endedAt,
      })
      .run();
  }

  function finished(
    mode: keyof typeof modes,
    userIds: string[],
    result: SessionResult,
    endedAt = Date.now() + 60_000,
  ): SessionFinishedEvent {
    return {
      sessionId: `live${++n}`,
      mode,
      config: {},
      roomId: 'w:room',
      guildId: null,
      origin: { kind: 'table' },
      seats: seated(mode, userIds).map((s) => ({
        seatId: s.seatId,
        team: s.team,
        user: s.userId ? { id: s.userId, name: s.userId, avatarUrl: '' } : null,
      })),
      result,
      gameIds: [],
      endedAt,
    };
  }

  const unlockedIds = (userId: string) =>
    t.services.achievements
      .list(userId)
      .filter((a) => a.unlockedAt !== null)
      .map((a) => a.id);

  it('backfills from stored games the first time, then counts new games once', () => {
    const alice = t.signIn('alice');
    storeSession('standard', ['alice', 'bob'], win('white'));
    storeSession('standard', ['bob', 'alice'], win('black'));
    storeSession('standard', ['alice', 'bob'], win('black'));
    storeSession('standard', ['alice', 'bob'], { kind: 'aborted', winners: [], reason: 'aborted' });
    const before = t.services.achievements.list(alice.user.id);
    expect(before.filter((a) => a.unlockedAt !== null).map((a) => a.id)).toEqual(['first-game', 'first-win']);
    expect(before.find((a) => a.id === 'wins-10')).toMatchObject({ progress: 2, goal: 10 });
    expect(before.find((a) => a.id === 'modes-3')).toMatchObject({ progress: 1, goal: 3 });

    const unlocks: AchievementId[][] = [];
    t.services.events.on('achievement.unlocked', (e) => {
      if (e.userId === alice.user.id) unlocks.push(e.ids);
    });
    const chaosWin = finished('chaos', ['alice', 'bob'], win(seatsOf('chaos')[0]!.team));
    t.services.events.emit('session.finished', chaosWin);
    // An event for a game the backfill already read changes nothing.
    t.services.events.emit('session.finished', { ...chaosWin, sessionId: 'old', endedAt: Date.now() - 120_000 });
    const after = t.services.achievements.list(alice.user.id);
    expect(after.find((a) => a.id === 'wins-10')?.progress).toBe(3);
    expect(after.find((a) => a.id === 'modes-3')?.progress).toBe(2);
    expect(unlocks).toEqual([['chaos-survivor']]);
    expect(unlockedIds('bob')).toEqual(['first-game', 'first-win']);
  });

  it('counts a game that ends right as a new player is first evaluated only once', () => {
    t.signIn('carol');
    const endedAt = Date.now() - 1000;
    storeSession('standard', ['carol', 'dan'], win('white'), endedAt);
    t.services.events.emit('session.finished', finished('standard', ['carol', 'dan'], win('white'), endedAt));
    expect(t.services.achievements.list('carol').find((a) => a.id === 'wins-10')?.progress).toBe(1);
  });

  it('unlocks School, Daily quest and tournament achievements from their events', () => {
    const alice = t.signIn('alice');
    const unit = SCHOOL[0]!;
    for (const lesson of unit.lessons)
      t.services.learn.record(alice.user.id, { item: `school/${unit.id}/${lesson.id}`, outcome: 'pass', stars: 2 });
    for (const day of [5, 6, 7]) {
      t.services.db
        .insert(dailyAttempts)
        .values({
          userId: alice.user.id,
          day,
          positionId: 'p',
          initialFen: 'start',
          color: 'white',
          level: 1,
          moves: '',
          moveTimes: [],
          status: 'won',
          ending: 'checkmate',
          termination: 'checkmate',
          playerMoves: 10,
          timeMs: 1000,
          turnStartedAt: 0,
          losingTurns: 0,
          startedAt: 0,
          endedAt: 1,
        })
        .run();
    }
    t.services.events.emit('daily.ended', { userId: alice.user.id, day: 7, status: 'won' });
    t.services.events.emit('tournament.finished', {
      tournamentId: 't1',
      communityId: 'w:room',
      format: 'arena',
      name: 'Friday',
      winnerId: alice.user.id,
    });
    // Daily quests count as games, so the first game and the first win come with them.
    expect(unlockedIds(alice.user.id)).toEqual(['first-game', 'first-win', 'school-unit', 'quest-win', 'quest-streak-3', 'tournament-win']);
    expect(t.services.achievements.list(alice.user.id).find((a) => a.id === 'wins-10')?.progress).toBe(0);
    expect(t.services.achievements.list(alice.user.id).find((a) => a.id === 'school-done')).toMatchObject({
      progress: 1,
      goal: SCHOOL.length,
    });
  });

  it('counts games against the computer for the first game and win, but not for wins against people', async () => {
    const alice = t.signIn('alice');
    const vsBot = { origin: 'computer', white: { kind: 'me' }, black: { kind: 'ai', level: 1 } } as const;
    await alice.api.games.save({ ...vsBot, pgn: '1. e4 e5 2. Nf3 Nc6 *' });
    expect(unlockedIds(alice.user.id)).toEqual([]);
    await alice.api.games.save({ ...vsBot, pgn: '[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1' });
    expect(unlockedIds(alice.user.id)).toEqual(['first-game']);
    // Fool's mate the other way round: alice is black and wins.
    await alice.api.games.save({ ...vsBot, white: { kind: 'ai', level: 1 }, black: { kind: 'me' }, pgn: '1. f3 e5 2. g4 Qh4# 0-1' });
    expect(unlockedIds(alice.user.id)).toEqual(['first-game', 'first-win']);
    expect(t.services.achievements.list(alice.user.id).find((a) => a.id === 'wins-10')?.progress).toBe(0);
  });
});

describe('cosmetics', () => {
  let t: TestContext;
  beforeEach(async () => {
    t = await createTestContext();
  });
  afterEach(() => t.close());

  it('owns the free items, refuses a locked one, and equips it once its achievement unlocks', async () => {
    const alice = t.signIn('alice');
    const start = await alice.api.cosmetics.mine();
    expect(start).toEqual({ owned: ['chessnut', 'classic', 'grape', 'neon', 'mint', 'rokCrew', 'rokStickers'], equipped: null });
    await expect(alice.api.cosmetics.equip({ pieces: 'chessnut', board: 'sunset' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect((await alice.api.cosmetics.mine()).equipped).toBeNull();

    expect((await alice.api.cosmetics.equip({ pieces: 'classic', board: 'mint' })).equipped).toEqual({ pieces: 'classic', board: 'mint' });
    t.services.events.emit('tournament.finished', {
      tournamentId: 't1',
      communityId: 'w:room',
      format: 'arena',
      name: 'x',
      winnerId: 'alice',
    });
    const after = await alice.api.cosmetics.equip({ pieces: 'classic', board: 'sunset' });
    expect(after.equipped).toEqual({ pieces: 'classic', board: 'sunset' });
    expect(after.owned).toContain('sunset');
    // Each player has their own pick.
    expect((await t.signIn('bob').api.cosmetics.mine()).equipped).toBeNull();
  });
});
