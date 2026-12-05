import { SCHOOL, schoolItemId } from './learn/catalog';

/**
 * Achievements: milestones of real play and learning. The server works out the facts below from what a
 * player did (games, School, the Daily quest, tournaments) and unlocks every achievement whose goal they
 * reach; some unlock a cosmetic (`cosmetics.ts`). Ids are stored, so never rename one.
 */
export const ACHIEVEMENT_IDS = [
  'first-game',
  'first-win',
  'wins-10',
  'wins-50',
  'modes-3',
  'team-game',
  'chaos-survivor',
  'discord-friends',
  'simul-host',
  'school-unit',
  'school-done',
  'quest-win',
  'quest-streak-3',
  'tournament-win',
] as const;
export type AchievementId = (typeof ACHIEVEMENT_IDS)[number];

/** What a player has done, as counts. Achievements compare one of these with a goal. */
export interface AchievementFacts {
  /** Finished games of any kind: live games, games against the computer and Daily quests (aborted ones don't count). */
  games: number;
  /** Games of any kind won, like `games`: the first win can come from the bot. */
  wins: number;
  /** Live games won: games against people, not the computer or the Daily quest. */
  peopleWins: number;
  /** Different modes won in (Chaos duels and Chaos free-for-all count as one). */
  winModes: number;
  /** Games with a teammate (Bughouse, Hand and brain, team 4 Player Chess). */
  teamGames: number;
  /** Chaos games finished without losing. */
  chaosSurvived: number;
  /** Games with at least one other person in a Discord Activity. */
  discordGames: number;
  /** Simuls played as the host. */
  simulsHosted: number;
  /** School units with every lesson and the checkpoint passed. */
  schoolUnits: number;
  questWins: number;
  /** Longest run of Daily quests won on days in a row. */
  bestQuestStreak: number;
  tournamentWins: number;
}

export const NO_FACTS: AchievementFacts = {
  games: 0,
  wins: 0,
  peopleWins: 0,
  winModes: 0,
  teamGames: 0,
  chaosSurvived: 0,
  discordGames: 0,
  simulsHosted: 0,
  schoolUnits: 0,
  questWins: 0,
  bestQuestStreak: 0,
  tournamentWins: 0,
};

/** Each achievement: the fact it counts and the goal that unlocks it. */
export const ACHIEVEMENT_GOALS: Record<AchievementId, { fact: keyof AchievementFacts; goal: number }> = {
  'first-game': { fact: 'games', goal: 1 },
  'first-win': { fact: 'wins', goal: 1 },
  'wins-10': { fact: 'peopleWins', goal: 10 },
  'wins-50': { fact: 'peopleWins', goal: 50 },
  'modes-3': { fact: 'winModes', goal: 3 },
  'team-game': { fact: 'teamGames', goal: 1 },
  'chaos-survivor': { fact: 'chaosSurvived', goal: 1 },
  'discord-friends': { fact: 'discordGames', goal: 1 },
  'simul-host': { fact: 'simulsHosted', goal: 1 },
  'school-unit': { fact: 'schoolUnits', goal: 1 },
  'school-done': { fact: 'schoolUnits', goal: SCHOOL.length },
  'quest-win': { fact: 'questWins', goal: 1 },
  'quest-streak-3': { fact: 'bestQuestStreak', goal: 3 },
  'tournament-win': { fact: 'tournamentWins', goal: 1 },
};

/** Every achievement these facts reach, in catalog order. */
export function reachedAchievements(facts: AchievementFacts): AchievementId[] {
  return ACHIEVEMENT_IDS.filter((id) => facts[ACHIEVEMENT_GOALS[id].fact] >= ACHIEVEMENT_GOALS[id].goal);
}

/** School units finished, from the best stars per Learn item (`school/<unit>/<lesson>` keys). */
export function schoolUnitsDone(stars: Readonly<Record<string, number>>): number {
  return SCHOOL.filter((unit) => unit.lessons.every((l) => (stars[schoolItemId(unit.id, l.id)] ?? 0) >= 1)).length;
}

/** One achievement on the profile: unlocked or not, and how far along (`progress` capped at `goal`). */
export interface AchievementView {
  id: AchievementId;
  /** When it unlocked; null while locked. */
  unlockedAt: number | null;
  progress: number;
  goal: number;
}
