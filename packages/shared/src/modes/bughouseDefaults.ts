/** Bughouse's default clock. Kept apart from the zod schemas so the web app's mode tiles can use it without loading zod. */
export const DEFAULT_BUGHOUSE_TIME_CONTROL = { initialMs: 5 * 60_000, incrementMs: 0 };
