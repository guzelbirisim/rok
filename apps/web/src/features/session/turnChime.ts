/** Waiting this long for your turn means you may have looked away, so it chimes even in a quick 1v1. */
export const LONG_WAIT_MS = 10_000;

/**
 * Whether the turn coming to you chimes. In a quick 1v1 the opponent's move sound already says it; the
 * chime is for when you might have missed that: the page is hidden or not focused, you waited long, or
 * several moves happen between your turns (`busy`: 4 Player Chess, FFA, team games, a simul's host).
 */
export function shouldChime({ away, waitedMs, busy }: { away: boolean; waitedMs: number; busy: boolean }): boolean {
  return away || busy || waitedMs > LONG_WAIT_MS;
}

/** Another player than the viewer's own team plays between the viewer's turns: more than one opponent. */
export function busyTurns(seats: readonly { team: string; user: { id: string } | null }[], yourTeams: ReadonlySet<string>): boolean {
  const others = new Set(seats.filter((s) => s.user && !yourTeams.has(s.team)).map((s) => s.user!.id));
  return others.size > 1;
}
