import { SURVEY_GAP_MS, SURVEYS, type SurveyId, type SurveyMoment } from '@rok/shared';
import type { SafeStorage } from '@/lib/storage';

/** When this device was last asked a survey (ms since the epoch). */
export const SURVEY_ASKED_KEY = 'chessdc.survey.asked';

/**
 * The survey to ask at this moment: the first of the room's sampled surveys meant for it, unless this
 * device was asked one less than 7 days ago. A last-asked time in the future (a clock set back) doesn't block.
 */
export function pickSurvey(roomSurveys: readonly SurveyId[], moment: SurveyMoment, askedAt: number | null, now: number): SurveyId | null {
  if (askedAt !== null && askedAt <= now && now - askedAt < SURVEY_GAP_MS) return null;
  return roomSurveys.find((id) => SURVEYS[id].active && SURVEYS[id].moment === moment) ?? null;
}

/**
 * The device's last-asked time. Also kept in memory, so a survey isn't asked again in this visit when
 * storage is blocked (Discord's iframe on some browsers).
 */
export function surveyClock(store: SafeStorage) {
  let inMemory: number | null = null;
  return {
    askedAt(): number | null {
      const stored = Number(store.get(SURVEY_ASKED_KEY));
      const saved = Number.isFinite(stored) && stored > 0 ? stored : null;
      return Math.max(saved ?? 0, inMemory ?? 0) || null;
    },
    markAsked(now: number): void {
      inMemory = now;
      store.set(SURVEY_ASKED_KEY, String(now));
    },
  };
}
