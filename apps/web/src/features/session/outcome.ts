import type { SessionView } from '@rok/shared';

export type ViewerOutcome = 'win' | 'loss' | 'draw' | 'aborted' | 'watched';

/** Teams the viewer plays for. */
export function viewerTeams(session: Pick<SessionView, 'seats' | 'yourSeats'>): Set<string> {
  return new Set(session.seats.filter((s) => session.yourSeats.includes(s.id)).map((s) => s.team));
}

/** How a finished session went for the viewer; null while it's still on. */
export function outcomeFor(session: Pick<SessionView, 'seats' | 'yourSeats' | 'result'>): ViewerOutcome | null {
  const { result } = session;
  if (!result) return null;
  if (result.kind === 'aborted') return 'aborted';
  const teams = viewerTeams(session);
  if (teams.size === 0) return 'watched';
  if (result.kind === 'draw') return 'draw';
  return result.winners.some((w) => teams.has(w)) ? 'win' : 'loss';
}

const REASONS: Record<string, string> = {
  checkmate: 'by checkmate',
  resign: 'by resignation',
  timeout: 'on time',
  abandoned: 'by abandonment',
  agreement: 'by agreement',
  stalemate: 'by stalemate',
  insufficient: 'by insufficient material',
  threefold: 'by repetition',
  'fifty-move': 'by the 50-move rule',
  aborted: 'before it really started',
};

/** "by checkmate", "on time": the mode's own words first (`ModeInfo.reasons`), then the shared ones, else the raw reason. */
export function reasonText(reason: string, modeReasons?: Readonly<Record<string, string>>): string {
  return modeReasons?.[reason] ?? REASONS[reason] ?? reason.replaceAll('-', ' ');
}

export type SessionBanner =
  | { kind: 'waiting'; missing: number }
  | { kind: 'your-turn' }
  | { kind: 'their-turn' }
  | { kind: 'opponent-away'; name: string }
  | { kind: 'watching' }
  | { kind: 'paused' }
  | { kind: 'over' };

/**
 * The one-line status above the game. `active` are the seats whose turn it is, `minPlayers` is only
 * used while waiting.
 */
export function bannerFor(
  session: Pick<SessionView, 'status' | 'seats' | 'yourSeats' | 'flagPending'>,
  active: string[],
  minPlayers: number,
): SessionBanner {
  if (session.status === 'waiting') {
    const seated = session.seats.filter((s) => s.user).length;
    return { kind: 'waiting', missing: Math.max(0, minPlayers - seated) };
  }
  if (session.status !== 'active') return { kind: 'over' };
  if (session.flagPending) return { kind: 'paused' };
  if (session.yourSeats.length === 0) return { kind: 'watching' };
  const teams = viewerTeams(session);
  const away = session.seats.find((s) => s.user && !s.connected && !teams.has(s.team));
  if (away?.user) return { kind: 'opponent-away', name: away.user.name };
  return active.some((id) => session.yourSeats.includes(id)) ? { kind: 'your-turn' } : { kind: 'their-turn' };
}
