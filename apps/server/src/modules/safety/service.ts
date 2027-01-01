import type { PlayerWarning, PublicUser, ReportedPlayer, ReportInput, ReportReason, Suspension } from '@rok/shared';
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lt, or } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { UserError } from '../../i18n';
import { everyDay } from '../../platform/daily';
import type { EventBus } from '../../platform/events';
import { HUB_TOPIC, hubTopic } from '../../platform/presence';
import type { TimeSource } from '../../sessions/time';
import type { GamesService } from '../games/service';
import type { UsersService } from '../users/service';
import { featureSwitches, playerBlocks, playerReports, playerSuspensions, playerWarnings } from './schema';

declare module '../../platform/events' {
  interface AppEvents {
    /** A player was suspended: whatever they have open with strangers ends. */
    'player.suspended': { userId: string };
    /** `userId` blocked `blockedId`: anything open between them ends. */
    'player.blocked': { userId: string; blockedId: string };
    /** Find an opponent was opened or closed by a maintainer. */
    'matchmaking.switched': { on: boolean };
  }
}

const DAY_MS = 24 * 60 * 60_000;
/** Reports dealt with are forgotten after this long. */
const KEEP_CLOSED_MS = 180 * DAY_MS;
/** Warnings are forgotten after this long: a year of good behavior is a clean slate. */
const KEEP_WARNINGS_MS = 365 * DAY_MS;
export const MAX_BLOCKS = 500;
const MAX_REPORTED = 100;

export interface SafetyServiceDeps {
  db: Db;
  events: EventBus;
  users: UsersService;
  games: GamesService;
  time: TimeSource;
  /** Discord user ids of the people who run this Rok (MAINTAINER_IDS). */
  maintainers: readonly string[];
}

/**
 * Keeps games with strangers pleasant: blocking, reports with fixed reasons, warnings, suspensions, and the switch that
 * closes Find an opponent. Maintainers (MAINTAINER_IDS) go through reports by hand: nothing suspends anyone
 * automatically, because an engine check alone is wrong too often.
 */
export class SafetyService {
  private readonly db: Db;
  private readonly events: EventBus;
  private readonly users: UsersService;
  private readonly games: GamesService;
  private readonly time: TimeSource;
  private readonly maintainers: ReadonlySet<string>;
  private matchmaking: boolean;
  /** Ends the daily clean-up. */
  readonly stop: () => void;

  constructor(deps: SafetyServiceDeps) {
    this.db = deps.db;
    this.events = deps.events;
    this.users = deps.users;
    this.games = deps.games;
    this.time = deps.time;
    this.maintainers = new Set(deps.maintainers);
    this.matchmaking = this.db.select().from(featureSwitches).where(eq(featureSwitches.id, 'matchmaking')).get()?.on ?? true;
    this.stop = everyDay(this.time, 'old-reports', () => this.forgetOldReports());
  }

  /** As the Privacy page promises: reports dealt with go after KEEP_CLOSED_MS, warnings after a year, suspensions that ran out at once. */
  private forgetOldReports(): void {
    const now = this.time.now();
    this.db
      .delete(playerReports)
      .where(and(isNotNull(playerReports.closedAt), lt(playerReports.closedAt, now - KEEP_CLOSED_MS)))
      .run();
    this.db
      .delete(playerWarnings)
      .where(lt(playerWarnings.createdAt, now - KEEP_WARNINGS_MS))
      .run();
    this.db.delete(playerSuspensions).where(lt(playerSuspensions.until, now)).run();
  }

  isMaintainer(userId: string): boolean {
    return this.maintainers.has(userId);
  }

  // ---------- blocks ----------

  block(userId: string, blockedId: string): void {
    if (userId === blockedId) throw new UserError('BAD_REQUEST', /*i18n*/ "You can't block yourself");
    if (!this.users.get(blockedId)) throw new UserError('NOT_FOUND', /*i18n*/ 'User not found');
    if (this.blockedIds(userId).length >= MAX_BLOCKS) {
      throw new UserError('CONFLICT', /*i18n*/ 'Your block list is full. Unblock someone first.');
    }
    this.db.insert(playerBlocks).values({ userId, blockedId, createdAt: this.time.now() }).onConflictDoNothing().run();
    this.events.emit('player.blocked', { userId, blockedId });
  }

  unblock(userId: string, blockedId: string): void {
    this.db
      .delete(playerBlocks)
      .where(and(eq(playerBlocks.userId, userId), eq(playerBlocks.blockedId, blockedId)))
      .run();
  }

  /** The people `userId` blocked, newest first. */
  blocked(userId: string): PublicUser[] {
    const ids = this.blockedIds(userId);
    const users = this.users.getMany(ids);
    return ids.flatMap((id) => users.get(id) ?? []);
  }

  private blockedIds(userId: string): string[] {
    return this.db
      .select({ id: playerBlocks.blockedId })
      .from(playerBlocks)
      .where(eq(playerBlocks.userId, userId))
      .orderBy(desc(playerBlocks.createdAt))
      .all()
      .map((r) => r.id);
  }

  /** Everyone `userId` must be kept apart from: whoever they blocked, and whoever blocked them. */
  apartFrom(userId: string): Set<string> {
    const rows = this.db
      .select()
      .from(playerBlocks)
      .where(or(eq(playerBlocks.userId, userId), eq(playerBlocks.blockedId, userId)))
      .all();
    return new Set(rows.map((r) => (r.userId === userId ? r.blockedId : r.userId)));
  }

  // ---------- reports ----------

  report(user: PublicUser, input: ReportInput): void {
    const { userId, reason, gameId, block } = input;
    if (userId === user.id) throw new UserError('BAD_REQUEST', /*i18n*/ "You can't report yourself");
    if (!this.users.get(userId)) throw new UserError('NOT_FOUND', /*i18n*/ 'User not found');
    // A report is about a game the two really played, or about the player alone.
    const game = gameId ? this.games.get(gameId) : null;
    const ids = game ? [game.white, game.black].flatMap((p) => (p.kind === 'user' ? [p.user.id] : [])) : [];
    const about = ids.includes(userId) && ids.includes(user.id) ? gameId : null;
    const now = this.time.now();
    // Saying the same thing again updates the open report instead of piling up.
    const same = and(
      eq(playerReports.reporterId, user.id),
      eq(playerReports.reportedId, userId),
      eq(playerReports.reason, reason),
      isNull(playerReports.closedAt),
    );
    const open = this.db.select().from(playerReports).where(same).get();
    if (open)
      this.db
        .update(playerReports)
        .set({ gameId: about ?? open.gameId, createdAt: now })
        .where(eq(playerReports.id, open.id))
        .run();
    else {
      this.db.insert(playerReports).values({ reporterId: user.id, reportedId: userId, reason, gameId: about, createdAt: now }).run();
    }
    if (block) this.block(user.id, userId);
  }

  /** Players with open reports: most different reporters first, then the newest report. */
  reported(): ReportedPlayer[] {
    const rows = this.db.select().from(playerReports).where(isNull(playerReports.closedAt)).orderBy(desc(playerReports.createdAt)).all();
    const users = this.users.getMany([...new Set(rows.flatMap((r) => [r.reportedId, r.reporterId]))]);
    const ids = [...new Set(rows.map((r) => r.reportedId))];
    const warned = this.db.select().from(playerWarnings).where(inArray(playerWarnings.userId, ids)).orderBy(desc(playerWarnings.id)).all();
    return [...Map.groupBy(rows, (r) => r.reportedId)]
      .sort(([, a], [, b]) => new Set(b.map((r) => r.reporterId)).size - new Set(a.map((r) => r.reporterId)).size)
      .slice(0, MAX_REPORTED)
      .flatMap(([id, own]): ReportedPlayer[] => {
        const user = users.get(id);
        if (!user) return [];
        const reports = own.flatMap(({ id: reportId, reason, gameId, reporterId, createdAt }) => {
          const by = users.get(reporterId);
          return by ? [{ id: reportId, reason, gameId, by, createdAt }] : [];
        });
        const warnings = warned.filter((w) => w.userId === id).map(({ reason, createdAt }) => ({ reason, createdAt }));
        return [{ user, reports, warnings, suspension: this.suspension(id) }];
      });
  }

  /** Every open report about a player is dealt with. */
  closeReports(reportedId: string): void {
    this.db
      .update(playerReports)
      .set({ closedAt: this.time.now() })
      .where(and(eq(playerReports.reportedId, reportedId), isNull(playerReports.closedAt)))
      .run();
  }

  // ---------- warnings ----------

  /** The oldest warning `userId` hasn't read. */
  warning(userId: string): PlayerWarning | null {
    return (
      this.db
        .select({ id: playerWarnings.id, reason: playerWarnings.reason })
        .from(playerWarnings)
        .where(and(eq(playerWarnings.userId, userId), isNull(playerWarnings.seenAt)))
        .orderBy(asc(playerWarnings.id))
        .get() ?? null
    );
  }

  /** Shows them what was reported and asks for better. Closes the open reports about them. */
  warn(by: PublicUser, userId: string, reason: ReportReason): void {
    if (!this.users.get(userId)) throw new UserError('NOT_FOUND', /*i18n*/ 'User not found');
    this.db.insert(playerWarnings).values({ userId, reason, byId: by.id, createdAt: this.time.now() }).run();
    this.closeReports(userId);
    this.events.notify(hubTopic(userId));
  }

  /** `userId` read it. */
  seenWarning(userId: string, id: number): void {
    this.db
      .update(playerWarnings)
      .set({ seenAt: this.time.now() })
      .where(and(eq(playerWarnings.id, id), eq(playerWarnings.userId, userId), isNull(playerWarnings.seenAt)))
      .run();
    this.events.notify(hubTopic(userId));
  }

  // ---------- suspensions ----------

  /** The suspension in force, or null. */
  suspension(userId: string): Suspension | null {
    const row = this.db
      .select()
      .from(playerSuspensions)
      .where(and(eq(playerSuspensions.userId, userId), this.inForce()))
      .get();
    return row ? { until: row.until, reason: row.reason } : null;
  }

  suspendedIds(): Set<string> {
    const rows = this.db.select({ id: playerSuspensions.userId }).from(playerSuspensions).where(this.inForce()).all();
    return new Set(rows.map((r) => r.id));
  }

  suspended(): { user: PublicUser; suspension: Suspension }[] {
    const rows = this.db.select().from(playerSuspensions).where(this.inForce()).orderBy(desc(playerSuspensions.createdAt)).all();
    const users = this.users.getMany(rows.map((r) => r.userId));
    return rows.flatMap(({ userId, until, reason }) => {
      const user = users.get(userId);
      return user ? [{ user, suspension: { until, reason } }] : [];
    });
  }

  /** `days` null: until lifted. Closes the open reports about them. */
  suspend(by: PublicUser, userId: string, days: number | null, reason: ReportReason): void {
    if (this.isMaintainer(userId)) throw new UserError('BAD_REQUEST', /*i18n*/ "Maintainers can't be suspended");
    if (!this.users.get(userId)) throw new UserError('NOT_FOUND', /*i18n*/ 'User not found');
    const now = this.time.now();
    const values = { userId, until: days === null ? null : now + days * DAY_MS, reason, byId: by.id, createdAt: now };
    this.db.insert(playerSuspensions).values(values).onConflictDoUpdate({ target: playerSuspensions.userId, set: values }).run();
    this.closeReports(userId);
    this.events.emit('player.suspended', { userId });
    this.events.notify(hubTopic(userId));
  }

  lift(userId: string): void {
    this.db.delete(playerSuspensions).where(eq(playerSuspensions.userId, userId)).run();
    this.events.notify(hubTopic(userId));
  }

  /** Whether these players may start a game together; `outside` any room, suspended players may not. */
  mayPlayTogether(userIds: readonly string[], outside: boolean): boolean {
    if (outside && userIds.some((id) => this.suspension(id))) return false;
    return userIds.every((id) => {
      const apart = this.apartFrom(id);
      return !userIds.some((other) => apart.has(other));
    });
  }

  /** Refuses games with strangers to a suspended player. */
  assertMayPlayStrangers(userId: string): void {
    if (this.suspension(userId)) {
      throw new UserError(
        'FORBIDDEN',
        /*i18n*/ 'Your account is suspended from games with people outside your rooms. You can still play with friends in a room.',
      );
    }
  }

  private inForce() {
    return or(isNull(playerSuspensions.until), gt(playerSuspensions.until, this.time.now()));
  }

  // ---------- the switch ----------

  get matchmakingOn(): boolean {
    return this.matchmaking;
  }

  setMatchmaking(on: boolean): void {
    const values = { id: 'matchmaking' as const, on, updatedAt: this.time.now() };
    this.db.insert(featureSwitches).values(values).onConflictDoUpdate({ target: featureSwitches.id, set: values }).run();
    if (this.matchmaking === on) return;
    this.matchmaking = on;
    this.events.emit('matchmaking.switched', { on });
    this.events.notify(HUB_TOPIC);
  }
}
