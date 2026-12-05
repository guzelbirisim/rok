/**
 * Deploy safety: games running during an update are stored by one release and resumed by the next,
 * so live state written by the previous release (N-1) must restore and play on in this one (N).
 *
 * `__fixtures__/*.json` holds stored games as the previous release wrote them, one per mode. This
 * test restores each with the current code, checks the downtime cost nobody clock time, and plays
 * a legal move. After a release, refresh them from the code just released (see AGENTS.md, "Deploy
 * safety"): `ROK_WRITE_FIXTURES=1 npx vitest run apps/server/src/sessions/restore.test.ts`.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { ChaosQueueSetup, ModeId, PublicUser, SessionView } from '@rok/shared';
import { CHAOS_QUEUE_COUNTDOWN_MS } from '@rok/shared';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { modes } from '../modes';
import { tournamentPairings, tournamentPlayers, tournaments } from '../modules/tournaments/schema';
import { gameSessions } from './schema';
import { createLiveTestContext, type LiveTestContext, type Player, ROOM } from './testing';

const FIXTURES = path.join(import.meta.dirname, '__fixtures__');
const WRITE = process.env.ROK_WRITE_FIXTURES === '1';

/** Stored rows of one scenario, exactly as the database holds them. */
interface Fixture {
  scenario: string;
  gameSessions: (typeof gameSessions.$inferSelect)[];
  tournaments: (typeof tournaments.$inferSelect)[];
  tournamentPlayers: (typeof tournamentPlayers.$inferSelect)[];
  tournamentPairings: (typeof tournamentPairings.$inferSelect)[];
}

const timeControl = { initialMs: 5 * 60_000, incrementMs: 2_000 };
const plainChaos = { variant: 'standard', guests: false, fog: false, draft: false } as const;

let t: LiveTestContext;

afterEach(() => t?.close());

/** A legal command for whoever sees `view`, or null when they have nothing to play right now. */
function nextCommand(view: SessionView): object | null {
  switch (view.mode) {
    case 'standard': {
      const uci = view.game?.legalMoves[0];
      return uci && view.game ? { type: 'move', uci, ply: view.game.moves.length } : null;
    }
    case 'handbrain': {
      const g = view.game;
      if (!g) return null;
      if (g.pickable[0]) return { type: 'pick', piece: g.pickable[0], ply: g.moves.length };
      return g.legalMoves[0] ? { type: 'move', uci: g.legalMoves[0], ply: g.moves.length } : null;
    }
    case 'simul': {
      const board = view.game?.boards.find((b) => b.legalMoves.length > 0);
      return board ? { type: 'move', board: board.seat, uci: board.legalMoves[0], ply: board.moves.length } : null;
    }
    case 'bughouse': {
      const g = view.game;
      for (const board of ['a', 'b'] as const) {
        const move = g?.legal[board].moves[0];
        if (g && move) return { type: 'move', board, move, ply: g.boards[board].moves.length };
      }
      return null;
    }
    case 'fourplayer': {
      const uci = view.game?.legalMoves[0];
      return uci && view.game ? { type: 'move', uci, ply: view.game.ply } : null;
    }
    case 'chaos':
    case 'chaosffa': {
      const move = view.game?.board?.moves[0];
      return move && view.game ? { type: 'move', id: move.id, ply: view.game.ply } : null;
    }
  }
}

/** Plays one legal move (or a brain's pick) for the first seated player who has one; returns its new revision. */
function playOne(id: string): number {
  const { sessions } = t.services;
  const users = new Map<string, PublicUser>();
  for (const seat of sessions.view(id, null).seats) if (seat.user) users.set(seat.user.id, seat.user);
  for (const user of users.values()) {
    const view = sessions.view(id, user);
    const command = nextCommand(view);
    if (command) return sessions.command(user, id, view.rev, command).rev;
  }
  throw new Error(`Nobody in ${id} has a legal move`);
}

/** Players 1..n in the room, seated in the mode's seat order at a table the first one opened, started. */
async function table(mode: ModeId, config: unknown, players: number): Promise<string> {
  const seats = modes[mode].seats(config as never).map((s) => s.id);
  const list: Player[] = [];
  for (let i = 1; i <= players; i++) {
    const p = t.signIn(String(i), `p${i}`);
    await p.join();
    list.push(p);
  }
  const id = t.services.sessions.createTable(list[0]!.user, t.services.rooms.get('w:room1')!, mode, config, seats[0]);
  for (const [i, p] of list.entries()) {
    if (i === 0) continue;
    await p.api.sessions.sit({ id, seatId: seats[i]! });
    await p.api.sessions.ready({ id, ready: true });
  }
  await list[0]!.api.sessions.start({ id });
  return id;
}

async function twoInRoom(): Promise<[Player, Player]> {
  const a = t.signIn('1', 'ann');
  const b = t.signIn('2', 'bo');
  await a.join();
  await b.join();
  return [a, b];
}

/** Each scenario leaves one game (or tournament) running with a few moves played and clocks ticking. */
const SCENARIOS: Record<string, { moves: number; setup: () => Promise<void> }> = {
  standard: {
    moves: 3,
    async setup() {
      const [ann, bo] = await twoInRoom();
      const setup = { mode: 'standard' as const, config: { timeControl, color: 'white' as const } };
      const challenge = await ann.api.lobby.challenge({ room: ROOM, to: bo.id, setup });
      await bo.api.lobby.accept({ id: challenge.id });
    },
  },
  handbrain: { moves: 3, setup: () => table('handbrain', { timeControl }, 4).then(() => undefined) },
  bughouse: { moves: 3, setup: () => table('bughouse', { timeControl }, 4).then(() => undefined) },
  fourplayer: { moves: 3, setup: () => table('fourplayer', { variant: 'ffa', timeControl }, 4).then(() => undefined) },
  simul: { moves: 3, setup: () => table('simul', { timeControl, colors: 'white' }, 3).then(() => undefined) },
  chaosffa: { moves: 3, setup: () => table('chaosffa', { mutators: plainChaos }, 4).then(() => undefined) },
  chaos: {
    moves: 3,
    async setup() {
      const [ann, bo] = await twoInRoom();
      const setup = { mode: 'chaos' as const, config: { mutators: plainChaos, timeControl, color: 'white' as const } };
      const challenge = await ann.api.lobby.challenge({ room: ROOM, to: bo.id, setup });
      await bo.api.lobby.accept({ id: challenge.id });
    },
  },
  'chaos-winner-stays': {
    moves: 3,
    async setup() {
      const [ann, bo] = await twoInRoom();
      const setup: ChaosQueueSetup = { mutators: plainChaos, timeControl };
      await ann.api.chaos.join({ room: ROOM, setup });
      await bo.api.chaos.join({ room: ROOM });
      t.time.advance(CHAOS_QUEUE_COUNTDOWN_MS);
    },
  },
  'tournament-arena': {
    moves: 3,
    async setup() {
      const [ann, bo] = await twoInRoom();
      const input = { format: 'arena' as const, room: ROOM, timeControl, durationMinutes: 30, startDelayMinutes: 0 };
      const { id } = await ann.api.tournaments.create(input);
      await bo.api.tournaments.join({ id });
      await ann.api.tournaments.start({ id });
    },
  },
};

function activeIds(): string[] {
  return t.services.db
    .select({ id: gameSessions.id })
    .from(gameSessions)
    .where(eq(gameSessions.status, 'active'))
    .all()
    .map((r) => r.id);
}

describe.runIf(WRITE)('write the session fixtures', () => {
  it.each(Object.keys(SCENARIOS))('%s', async (scenario) => {
    t = await createLiveTestContext();
    const { setup, moves } = SCENARIOS[scenario]!;
    await setup();
    const [id] = activeIds();
    expect(id).toBeDefined();
    for (let i = 0; i < moves; i++) {
      t.time.advance(3_000);
      playOne(id!);
    }
    t.time.advance(4_000);
    // A clean shutdown, like SIGTERM: live clocks are saved as of now.
    await t.restart();
    const { db } = t.services;
    const fixture: Fixture = {
      scenario,
      gameSessions: db.select().from(gameSessions).where(eq(gameSessions.status, 'active')).all(),
      tournaments: db.select().from(tournaments).all(),
      tournamentPlayers: db.select().from(tournamentPlayers).all(),
      tournamentPairings: db.select().from(tournamentPairings).all(),
    };
    fs.mkdirSync(FIXTURES, { recursive: true });
    fs.writeFileSync(path.join(FIXTURES, `${scenario}.json`), `${JSON.stringify(fixture, null, 2)}\n`);
  });
});

const fixtureFiles = fs.existsSync(FIXTURES) ? fs.readdirSync(FIXTURES).filter((f) => f.endsWith('.json')) : [];

describe.skipIf(WRITE)('stored games of the previous release', () => {
  it('cover every mode', () => {
    const covered = new Set(
      fixtureFiles.flatMap((f) => (JSON.parse(fs.readFileSync(path.join(FIXTURES, f), 'utf8')) as Fixture).gameSessions.map((s) => s.mode)),
    );
    expect([...covered].sort()).toEqual(Object.keys(modes).sort());
  });

  it.each(fixtureFiles)('%s restores and plays on', async (file) => {
    const fixture = JSON.parse(fs.readFileSync(path.join(FIXTURES, file), 'utf8')) as Fixture;
    t = await createLiveTestContext();
    const { db } = t.base.services;
    db.transaction((tx) => {
      if (fixture.tournaments.length > 0) tx.insert(tournaments).values(fixture.tournaments).run();
      if (fixture.tournamentPlayers.length > 0) tx.insert(tournamentPlayers).values(fixture.tournamentPlayers).run();
      if (fixture.tournamentPairings.length > 0) tx.insert(tournamentPairings).values(fixture.tournamentPairings).run();
      tx.insert(gameSessions).values(fixture.gameSessions).run();
    });
    // Down for a while after the old release stopped, then this release starts on its database.
    t.time.t = Math.max(t.time.t, ...fixture.gameSessions.map((s) => s.updatedAt));
    await t.restart(10 * 60_000);

    for (const stored of fixture.gameSessions) {
      const view = t.services.sessions.view(stored.id, null);
      expect(view.status).toBe('active');
      // Nobody lost thinking time to the downtime: each clock shows what it had when the old release stopped.
      const clocks = stored.clocks;
      for (const key of Object.keys(clocks?.remaining ?? {})) {
        const since = clocks?.running[key];
        const left = (clocks?.remaining[key] ?? 0) - (since === undefined ? 0 : stored.updatedAt - since);
        expect(view.clocks?.[key]?.remainingMs, key).toBe(Math.max(0, left));
      }
      expect(playOne(stored.id)).toBeGreaterThan(view.rev);
      expect(t.services.sessions.view(stored.id, null).status).toBe('active');
    }
    for (const stored of fixture.tournaments) {
      expect(t.services.tournaments.view(stored.id, null).status).toBe(stored.status);
    }
  });
});
