// Every table, so Drizzle (queries, drizzle-kit, test databases) sees the whole schema.
// Modules add one line here for their schema.ts.
export * from '../modules/chesscom/schema';
export * from '../modules/daily/schema';
export * from '../modules/games/schema';
export * from '../modules/tournaments/schema';
export * from '../modules/users/schema';
export * from '../sessions/schema';
