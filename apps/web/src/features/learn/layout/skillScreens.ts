import type { ComponentType } from 'react';

/** A skill's exercise screen for one level (1 to 5). */
export type SkillScreen = ComponentType<{ level: number }>;

/** Skill id to screen. Each Learn area (openings, endgames, exercises) exports one from its `skills.tsx`. */
export type SkillScreens = Partial<Record<string, SkillScreen>>;
