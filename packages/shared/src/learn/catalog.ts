/**
 * Every Learn item a player can make progress on. Progress ids are built from these
 * (`school/<unit>/<lesson>`, `skill/<skill>/<level>`, `drill/<id>`, `opening/<course>`);
 * `learn.record` rejects anything else. Content (lesson steps, exercises) lives on the server.
 */

export const UNIT_IDS = ['pieces', 'captures', 'mates', 'forks', 'pins', 'openings'] as const;
export type UnitId = (typeof UNIT_IDS)[number];

export interface CatalogLesson {
  id: string;
  title: string;
  /** One line for the Up next card. */
  summary: string;
  /** Steps in the lesson (a checkpoint has 6 puzzles). Slice content tests keep this in sync. */
  steps: number;
  minutes: number;
  /** A checkpoint is 6 library puzzles from `themes`, graded by `checkpointStars`. */
  checkpoint?: { themes: readonly string[]; maxRating?: number };
}

export interface CatalogUnit {
  id: UnitId;
  title: string;
  /** Piece art on the map node, react-chessboard key. */
  piece: 'wN' | 'wQ' | 'wK' | 'wR' | 'wB' | 'wP';
  lessons: readonly CatalogLesson[];
}

const lesson = (id: string, title: string, summary: string, steps: number, minutes: number): CatalogLesson => ({
  id,
  title,
  summary,
  steps,
  minutes,
});
const checkpoint = (themes: readonly string[], maxRating?: number): CatalogLesson => ({
  id: 'checkpoint',
  title: 'Checkpoint',
  summary: 'Six puzzles on what this unit taught. Solve four to pass.',
  steps: 6,
  minutes: 5,
  checkpoint: maxRating ? { themes, maxRating } : { themes },
});

export const SCHOOL: readonly CatalogUnit[] = [
  {
    id: 'pieces',
    title: 'How pieces move',
    piece: 'wN',
    lessons: [
      lesson('rook', 'The rook', 'The rook moves in straight lines.', 4, 3),
      lesson('bishop', 'The bishop', 'The bishop slides on diagonals.', 4, 3),
      lesson('knight', 'The knight', 'The knight jumps in an L.', 4, 3),
      lesson('queen', 'The queen', 'The queen moves like a rook and a bishop.', 4, 3),
      lesson('king', 'The king', 'The king takes one step at a time.', 4, 3),
      lesson('pawns', 'Pawns', 'Pawns march forward and promote.', 5, 4),
    ],
  },
  {
    id: 'captures',
    title: 'Captures and check',
    piece: 'wQ',
    lessons: [
      lesson('taking', 'Taking pieces', 'Land on an enemy piece to capture it.', 4, 3),
      lesson('values', 'Piece values', 'Pawn 1, knight 3, bishop 3, rook 5, queen 9.', 4, 4),
      lesson('check', 'Check', 'Three ways out: move, block or capture.', 5, 4),
      lesson('hanging', "Don't hang your pieces", 'Attacked and not defended means lost.', 4, 4),
      lesson('special', 'Castling and en passant', 'Two special moves every player needs.', 5, 5),
      checkpoint(['hangingPiece']),
    ],
  },
  {
    id: 'mates',
    title: 'Checkmate patterns',
    piece: 'wK',
    lessons: [
      lesson('mate-or-stalemate', 'Checkmate or stalemate?', 'Tell a win from a draw.', 4, 4),
      lesson('back-rank', 'Back-rank mate', 'A king stuck behind its own pawns.', 4, 4),
      lesson('queen-mate', 'Queen and king mate', 'Push the king to the edge together.', 5, 5),
      lesson('rook-ladder', 'The rook ladder', 'Two rooks walk the king off the board.', 4, 4),
      lesson('smothered', 'Smothered mate', 'A knight mates a king boxed in by its own pieces.', 4, 4),
      checkpoint(['mateIn1', 'backRankMate']),
    ],
  },
  {
    id: 'forks',
    title: 'Forks',
    piece: 'wN',
    lessons: [
      lesson('double-attack', 'Double attack', 'One move, two threats.', 4, 4),
      lesson('pawn-forks', 'Pawn forks', 'The smallest piece makes the cheapest fork.', 4, 4),
      lesson('queen-forks', 'Queen forks', 'The queen hits in eight directions.', 4, 4),
      lesson('knight-fork', 'The knight fork', 'One knight, two targets.', 4, 5),
      lesson('royal-fork', 'The royal fork', 'Fork the king and the queen.', 4, 4),
      checkpoint(['fork']),
    ],
  },
  {
    id: 'pins',
    title: 'Pins and skewers',
    piece: 'wB',
    lessons: [
      lesson('pins', 'What a pin is', 'A piece that cannot move without losing something behind it.', 4, 4),
      lesson('pile-up', 'Pile up on a pin', 'Attack a pinned piece again and again.', 4, 4),
      lesson('escape', 'Get out of a pin', 'Break the pin before it costs you.', 4, 4),
      lesson('skewers', 'Skewers', 'A pin in reverse: the big piece is in front.', 4, 4),
      lesson('discovered', 'Discovered attacks', 'Move one piece to unleash another.', 4, 5),
      checkpoint(['pin', 'skewer', 'discoveredAttack']),
    ],
  },
  {
    id: 'openings',
    title: 'Opening basics',
    piece: 'wP',
    lessons: [
      lesson('center', 'Control the center', 'Pawns and pieces aim at the middle.', 4, 4),
      lesson('develop', 'Develop your pieces', 'Knights and bishops out first.', 4, 4),
      lesson('castle', 'Castle early', 'Tuck the king away and connect the rooks.', 4, 4),
      lesson('queen-early', "Don't rush the queen", 'Why bringing the queen out early backfires.', 4, 4),
      lesson('italian', 'Your first opening', 'The Italian Game, move by move.', 5, 5),
      checkpoint(['opening'], 900),
    ],
  },
];

export const SCHOOL_MAX_STARS = SCHOOL.length * 3;

export const SKILL_COLUMNS = ['calculation', 'strategy', 'endgame', 'openings'] as const;
export type SkillColumn = (typeof SKILL_COLUMNS)[number];

export interface CatalogSkill {
  id: string;
  title: string;
  column: SkillColumn;
  /** 1 to 4 within its column. */
  index: number;
  /** Not built in this phase: always locked with "Coming later". */
  later?: true;
}

export const SKILL_LEVELS = 5;

export const SKILLS: readonly CatalogSkill[] = [
  { id: 'visualize', title: 'Visualize the board', column: 'calculation', index: 1 },
  { id: 'counting', title: 'Count the captures', column: 'calculation', index: 2 },
  { id: 'guess', title: 'Guess the move', column: 'calculation', index: 3 },
  { id: 'calc-deep', title: 'Calculate 3 moves deep', column: 'calculation', index: 4, later: true },
  { id: 'structures', title: 'Pawn structures', column: 'strategy', index: 1 },
  { id: 'good-bad-pieces', title: 'Good and bad pieces', column: 'strategy', index: 2 },
  { id: 'threats', title: 'What do they want?', column: 'strategy', index: 3 },
  { id: 'plan', title: 'Making a plan', column: 'strategy', index: 4, later: true },
  { id: 'key-squares', title: 'Key squares', column: 'endgame', index: 1 },
  { id: 'opposition', title: 'Opposition', column: 'endgame', index: 2 },
  { id: 'rook-endings', title: 'Rook endings', column: 'endgame', index: 3 },
  { id: 'bishop-knight', title: 'Bishop vs knight', column: 'endgame', index: 4, later: true },
  { id: 'repertoire', title: 'Your repertoire', column: 'openings', index: 1 },
  { id: 'traps', title: 'Opening traps', column: 'openings', index: 2 },
  { id: 'middlegames', title: 'Typical middlegames', column: 'openings', index: 3, later: true },
  { id: 'gambits', title: 'Gambits', column: 'openings', index: 4, later: true },
];

export const DRILL_IDS = ['queen-mate', 'rook-mate', 'king-pawn', 'hold-draw'] as const;
export type DrillId = (typeof DRILL_IDS)[number];

export const OPENING_COURSE_IDS = [
  'italian',
  'ruy-lopez',
  'scotch',
  'london',
  'queens-gambit',
  'caro-kann-advance',
  'french-advance',
  'alapin',
  'italian-black',
  'qgd',
] as const;
export type OpeningCourseId = (typeof OPENING_COURSE_IDS)[number];

export type LearnItem =
  | { kind: 'school'; unit: UnitId; lesson: string }
  | { kind: 'skill'; skill: string; level: number }
  | { kind: 'drill'; drill: DrillId }
  | { kind: 'opening'; course: OpeningCourseId };

export const schoolItemId = (unit: UnitId, lesson: string) => `school/${unit}/${lesson}`;
export const skillItemId = (skill: string, level: number) => `skill/${skill}/${level}`;

/** Parses a progress id; null for anything not in the catalog (including "Coming later" skills). */
export function parseLearnItem(id: string): LearnItem | null {
  const parts = id.split('/');
  const [kind, a, b] = parts;
  if (kind === 'school' && parts.length === 3) {
    const unit = SCHOOL.find((u) => u.id === a);
    return unit?.lessons.some((l) => l.id === b) ? { kind, unit: unit.id, lesson: b as string } : null;
  }
  if (kind === 'skill' && parts.length === 3) {
    const level = Number(b);
    const skill = SKILLS.find((s) => s.id === a && !s.later);
    return skill && Number.isInteger(level) && level >= 1 && level <= SKILL_LEVELS && String(level) === b
      ? { kind, skill: skill.id, level }
      : null;
  }
  if (kind === 'drill' && parts.length === 2) return DRILL_IDS.includes(a as DrillId) ? { kind, drill: a as DrillId } : null;
  if (kind === 'opening' && parts.length === 2)
    return OPENING_COURSE_IDS.includes(a as OpeningCourseId) ? { kind, course: a as OpeningCourseId } : null;
  return null;
}

/** All valid progress ids, for tests and validation. */
export function allLearnItemIds(): string[] {
  return [
    ...SCHOOL.flatMap((u) => u.lessons.map((l) => schoolItemId(u.id, l.id))),
    ...SKILLS.filter((s) => !s.later).flatMap((s) => Array.from({ length: SKILL_LEVELS }, (_, i) => skillItemId(s.id, i + 1))),
    ...DRILL_IDS.map((d) => `drill/${d}`),
    ...OPENING_COURSE_IDS.map((c) => `opening/${c}`),
  ];
}
