import { sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import {
  COMMUNITY_KINDS,
  dailyAttempts,
  dailyGuildMembers,
  discordCommunities,
  gameParticipants,
  gameSessions,
  games,
  learnAttempts,
  puzzleSeen,
  users,
} from '../../db/schema';
import type { DailyAggregates } from '../../platform/metrics';

const DAY_MS = 24 * 3600 * 1000;

/**
 * The once-a-day product numbers, counted from what the database already stores to run features.
 * Only counts leave this function: no ids, no names (Discord Developer Policy: aggregated data only).
 * "Active" means signed in, finished a game, played the Daily quest, or practiced in Learn.
 */
export function computeDailyAggregates(db: Db, now: number): DailyAggregates {
  const day = now - DAY_MS;
  const week = now - 7 * DAY_MS;

  const activeUsers = (since: number) =>
    db.get<{ n: number }>(sql`
      select count(*) as n from (
        select ${users.id} from ${users} where ${users.updatedAt} >= ${since}
        union select ${gameParticipants.userId} from ${gameParticipants} where ${gameParticipants.endedAt} >= ${since}
        union select ${dailyAttempts.userId} from ${dailyAttempts} where ${dailyAttempts.startedAt} >= ${since}
        union select ${learnAttempts.userId} from ${learnAttempts} where ${learnAttempts.at} >= ${since}
        union select ${puzzleSeen.userId} from ${puzzleSeen} where ${puzzleSeen.at} >= ${since}
      )`).n;

  // Session and game `guild_id`s are servers; the Daily quest's communities are servers or DM and group
  // DM channels, told apart by `discord_communities` (`unknown` when nothing told it yet).
  const activeCommunities = (since: number) => {
    const counts: Record<string, number> = Object.fromEntries(COMMUNITY_KINDS.map((kind) => [kind, 0]));
    const rows = db.all<{ kind: string; n: number }>(sql`
      select case when c.kind is null or c.kind = 'unknown' then a.k else c.kind end as kind, count(*) as n from (
        select g, min(k) as k from (
          select ${gameSessions.guildId} as g, 'guild' as k from ${gameSessions} where ${gameSessions.startedAt} >= ${since}
          union all select ${games.guildId}, 'guild' from ${games} where ${games.endedAt} >= ${since}
          union all select ${dailyGuildMembers.guildId}, 'unknown' from ${dailyGuildMembers} where ${dailyGuildMembers.seenAt} >= ${since}
        ) where g is not null group by g
      ) a left join ${discordCommunities} c on c.id = a.g
      group by 1`);
    for (const { kind, n } of rows) counts[kind] = n;
    return counts;
  };
  const communitiesDay = activeCommunities(day);
  const communitiesWeek = activeCommunities(week);

  const gamesByMode: Record<string, number> = {};
  const sessionGames = db.all<{ mode: string; n: number }>(sql`
    select ${gameSessions.mode} as mode, count(*) as n from ${gameSessions}
    where ${gameSessions.startedAt} >= ${day} and ${gameSessions.status} != 'aborted'
    group by ${gameSessions.mode}`);
  for (const { mode, n } of sessionGames) gamesByMode[mode] = n;
  gamesByMode.computer = db.get<{ n: number }>(
    sql`select count(*) as n from ${games} where ${games.origin} = 'computer' and ${games.endedAt} >= ${day}`,
  ).n;

  const questPlayers = db.get<{ n: number }>(
    sql`select count(distinct ${dailyAttempts.userId}) as n from ${dailyAttempts} where ${dailyAttempts.startedAt} >= ${day}`,
  ).n;

  // Progress ids start with their kind: school/…, skill/…, drill/…, opening/….
  const learnCompletions: Record<string, number> = { school: 0, skill: 0, drill: 0, opening: 0 };
  const passed = db.all<{ kind: string; n: number }>(sql`
    select substr(${learnAttempts.item}, 1, instr(${learnAttempts.item}, '/') - 1) as kind, count(*) as n from ${learnAttempts}
    where ${learnAttempts.outcome} = 'pass' and ${learnAttempts.at} >= ${day}
    group by kind`);
  for (const { kind, n } of passed) if (kind in learnCompletions) learnCompletions[kind] = n;
  learnCompletions.puzzle = db.get<{ n: number }>(
    sql`select count(*) as n from ${puzzleSeen} where ${puzzleSeen.outcome} = 'solved' and ${puzzleSeen.at} >= ${day}`,
  ).n;

  return {
    activeUsers: { day: activeUsers(day), week: activeUsers(week) },
    activeServers: { day: communitiesDay.guild ?? 0, week: communitiesWeek.guild ?? 0 },
    activeCommunities: { day: communitiesDay, week: communitiesWeek },
    gamesByMode,
    questPlayers,
    learnCompletions,
  };
}
