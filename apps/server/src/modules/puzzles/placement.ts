import { type LibraryPuzzle, PLACEMENT_PUZZLES, SCHOOL } from '@rok/shared';

/** Beginner to intermediate, like the school checkpoints but a little wider. */
const BAND = { min: 400, max: 1000 } as const;

/** One theme group per checkpoint of units 2 to 6, plus a mate in 2 (spec decision 5), with its rating cap. */
export function placementGroups(): { themes: readonly string[]; max: number }[] {
  const groups = SCHOOL.flatMap((u) => u.lessons.flatMap((l) => (l.checkpoint ? [l.checkpoint] : []))).map((c) => ({
    themes: c.themes,
    max: Math.min(BAND.max, c.maxRating ?? BAND.max),
  }));
  return [...groups, { themes: ['mateIn2'], max: BAND.max }];
}

type Pick = (themes: readonly string[], band: { min: number; max: number }, n: number, random: () => number) => LibraryPuzzle[];

/** The six placement puzzles: one per group, never the same puzzle twice. */
export function pickPlacement(pick: Pick, random: () => number): LibraryPuzzle[] {
  const out: LibraryPuzzle[] = [];
  for (const group of placementGroups()) {
    const found = pick(group.themes, { min: BAND.min, max: group.max }, PLACEMENT_PUZZLES, random).find(
      (p) => !out.some((o) => o.id === p.id),
    );
    if (found) out.push(found);
  }
  return out;
}
