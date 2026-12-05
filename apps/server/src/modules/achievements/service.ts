import {
  ACHIEVEMENT_GOALS,
  ACHIEVEMENT_IDS,
  type AchievementFacts,
  type AchievementId,
  type AchievementView,
  reachedAchievements,
  schoolUnitsDone,
} from '@rok/shared';
import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import type { EventBus } from '../../platform/events';
import { gameSessions } from '../../sessions/schema';
import type { SessionFinishedEvent } from '../../sessions/service';
import type { TimeSource } from '../../sessions/time';
import type { ModeRegistry } from '../../sessions/types';
import { tournamentPlayers, tournaments } from '../tournaments/schema';
import { type PlayedSession, type SessionFacts, sessionFacts } from './facts';
import { achievementStats, userAchievements } from './schema';

declare module '../../platform/events' {
  interface AppEvents {
    /** Achievements a player just unlocked, in catalog order. */
    'achievement.unlocked': { userId: string; ids: AchievementId[] };
  }
}

type StatsRow = typeof achievementStats.$inferSelect;

export interface AchievementsServiceDeps {
  db: Db;
  events: EventBus;
  /** Seat teams of stored sessions, for the backfill. */
  modes: ModeRegistry;
  time: TimeSource;
  learn: { bestStars(userId: string, prefix: string): Record<string, number> };
  daily: { questRecord(userId: string): { finished: number; wins: number; bestStreak: number } };
  /** Saved games against the in-browser computer: they count for the first game and the first win. */
  games: { computerRecord(userId: string): { games: number; wins: number } };
  tournaments: { view(id: string, viewer: null): { standings: { user: { id: string }; games: number }[] } };
}

/**
 * Achievements: unlocked when a player's facts reach a goal (`ACHIEVEMENT_GOALS`), checked when something
 * that can change them happens (a game, a Learn result, a Daily quest, a tournament) and when the player
 * looks. Game facts are running counts (`achievement_stats`); the first time a player is evaluated they are
 * backfilled from stored sessions and tournaments. School and quest facts are read from their modules.
 */
export class AchievementsService {
  private readonly db: Db;
  private readonly events: EventBus;
  private readonly deps: AchievementsServiceDeps;
  private readonly unsubscribe: (() => void)[];

  constructor(deps: AchievementsServiceDeps) {
    this.db = deps.db;
    this.events = deps.events;
    this.deps = deps;
    this.unsubscribe = [
      this.events.on('session.finished', (e) => this.sessionFinished(e)),
      this.events.on('tournament.finished', ({ winnerId }) => {
        if (winnerId) this.tournamentWon(winnerId);
      }),
      this.events.on('learn.recorded', ({ userId }) => this.evaluate(userId)),
      this.events.on('daily.ended', ({ userId }) => this.evaluate(userId)),
    ];
  }

  stop(): void {
    for (const off of this.unsubscribe) off();
  }

  /** Every achievement with the player's progress; evaluates first, so a first look backfills. */
  list(userId: string): AchievementView[] {
    const facts = this.facts(userId);
    this.unlock(userId, facts);
    const unlocked = new Map(this.unlockedRows(userId).map((r) => [r.achievementId, r.unlockedAt]));
    return ACHIEVEMENT_IDS.map((id) => {
      const { fact, goal } = ACHIEVEMENT_GOALS[id];
      return { id, unlockedAt: unlocked.get(id) ?? null, progress: Math.min(facts[fact], goal), goal };
    });
  }

  /** The player's unlocked achievements (no evaluation). */
  unlocked(userId: string): Set<AchievementId> {
    return new Set(this.unlockedRows(userId).map((r) => r.achievementId));
  }

  /** Unlocks whatever the player's facts reach now; returns the new ones and announces them. */
  evaluate(userId: string): AchievementId[] {
    return this.unlock(userId, this.facts(userId));
  }

  private unlock(userId: string, facts: AchievementFacts): AchievementId[] {
    const have = this.unlocked(userId);
    const fresh = reachedAchievements(facts).filter((id) => !have.has(id));
    if (fresh.length === 0) return fresh;
    const now = this.deps.time.now();
    this.db
      .insert(userAchievements)
      .values(fresh.map((achievementId) => ({ userId, achievementId, unlockedAt: now })))
      .onConflictDoNothing()
      .run();
    this.events.emit('achievement.unlocked', { userId, ids: fresh });
    return fresh;
  }

  private unlockedRows(userId: string) {
    return this.db
      .select({ achievementId: userAchievements.achievementId, unlockedAt: userAchievements.unlockedAt })
      .from(userAchievements)
      .where(eq(userAchievements.userId, userId))
      .all();
  }

  private facts(userId: string): AchievementFacts {
    const stats = this.stored(userId) ?? this.backfill(userId);
    const quests = this.deps.daily.questRecord(userId);
    const computer = this.deps.games.computerRecord(userId);
    return {
      games: stats.games + computer.games + quests.finished,
      wins: stats.wins + computer.wins + quests.wins,
      peopleWins: stats.wins,
      winModes: stats.winModes.length,
      teamGames: stats.teamGames,
      chaosSurvived: stats.chaosSurvived,
      discordGames: stats.discordGames,
      simulsHosted: stats.simulsHosted,
      tournamentWins: stats.tournamentWins,
      schoolUnits: schoolUnitsDone(this.deps.learn.bestStars(userId, 'school')),
      questWins: quests.wins,
      bestQuestStreak: quests.bestStreak,
    };
  }

  private stored(userId: string): StatsRow | undefined {
    return this.db.select().from(achievementStats).where(eq(achievementStats.userId, userId)).get();
  }

  private sessionFinished(event: SessionFinishedEvent): void {
    const userIds = new Set(event.seats.flatMap((s) => (s.user ? [s.user.id] : [])));
    for (const userId of userIds) {
      const facts = sessionFacts(event, userId);
      const row = this.stored(userId);
      // A backfill that ran at or after the end already counted this game (it was stored before the event).
      if (facts && row && event.endedAt > row.backfilledAt) this.save(add(row, facts));
      this.evaluate(userId);
    }
  }

  private tournamentWon(userId: string): void {
    const row = this.stored(userId);
    // Without a row the backfill below counts this tournament: it is stored as finished before the event.
    if (row) this.save({ ...row, tournamentWins: row.tournamentWins + 1 });
    this.evaluate(userId);
  }

  private save(row: StatsRow): void {
    const { userId, ...rest } = { ...row, updatedAt: this.deps.time.now() };
    this.db.update(achievementStats).set(rest).where(eq(achievementStats.userId, userId)).run();
  }

  /** Counts every stored finished session and tournament of the player, once. */
  private backfill(userId: string): StatsRow {
    const now = this.deps.time.now();
    let row: StatsRow = {
      userId,
      games: 0,
      wins: 0,
      winModes: [],
      teamGames: 0,
      chaosSurvived: 0,
      discordGames: 0,
      simulsHosted: 0,
      tournamentWins: this.tournamentsWon(userId),
      backfilledAt: now,
      updatedAt: now,
    };
    for (const session of this.playedSessions(userId)) {
      const facts = sessionFacts(session, userId);
      if (facts) row = add(row, facts);
    }
    this.db.insert(achievementStats).values(row).onConflictDoNothing().run();
    return row;
  }

  private playedSessions(userId: string): PlayedSession[] {
    const rows = this.db
      .select({
        mode: gameSessions.mode,
        config: gameSessions.config,
        roomId: gameSessions.roomId,
        seats: gameSessions.seats,
        result: gameSessions.result,
      })
      .from(gameSessions)
      .where(
        and(
          eq(gameSessions.status, 'finished'),
          sql`exists (select 1 from json_each(${gameSessions.seats}) where json_extract(value, '$.user.id') = ${userId})`,
        ),
      )
      .all();
    return rows.flatMap(({ mode, config, roomId, seats, result }) => {
      const specs = this.deps.modes[mode]?.seats(config);
      if (!specs || !result) return [];
      const teamOf = new Map(specs.map((s) => [s.id, s.team]));
      return [{ mode, roomId, result, seats: seats.map((s) => ({ team: teamOf.get(s.seatId) ?? '', user: s.user })) }];
    });
  }

  /** Finished tournaments the player came first in, with at least one game played. */
  private tournamentsWon(userId: string): number {
    const ids = this.db
      .select({ id: tournaments.id })
      .from(tournamentPlayers)
      .innerJoin(tournaments, eq(tournaments.id, tournamentPlayers.tournamentId))
      .where(and(eq(tournamentPlayers.userId, userId), eq(tournaments.status, 'finished')))
      .all();
    return ids.filter(({ id }) => {
      const { standings } = this.deps.tournaments.view(id, null);
      return standings[0]?.user.id === userId && standings.some((s) => s.games > 0);
    }).length;
  }
}

/** The stats with one more finished game. */
function add(row: StatsRow, facts: SessionFacts): StatsRow {
  const n = (yes: boolean) => (yes ? 1 : 0);
  return {
    ...row,
    games: row.games + 1,
    wins: row.wins + n(facts.won),
    winModes: facts.won && !row.winModes.includes(facts.family) ? [...row.winModes, facts.family] : row.winModes,
    teamGames: row.teamGames + n(facts.team),
    chaosSurvived: row.chaosSurvived + n(facts.chaosSurvived),
    discordGames: row.discordGames + n(facts.discord),
    simulsHosted: row.simulsHosted + n(facts.simulHost),
  };
}
