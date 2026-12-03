export interface MatchAccess {
  status: string;
  /** Set by the router on the route that renders the not-found page for an unknown URL. */
  _notFound?: boolean;
  staticData: { public?: boolean; compact?: boolean };
}

export interface RouteAccess {
  /** Reachable while signed out. */
  isPublic: boolean;
  /** Renders its own picture-in-picture view. */
  ownsCompact: boolean;
}

/**
 * Access policy of the page being shown, decided by the deepest matched route (the destination),
 * never by its layouts. A not-found page has nothing to protect and no compact view of its own.
 */
export function routeAccess(matches: readonly MatchAccess[]): RouteAccess {
  if (matches.some((m) => m.status === 'notFound' || m._notFound)) return { isPublic: true, ownsCompact: false };
  const destination = matches.at(-1);
  return { isPublic: destination?.staticData.public === true, ownsCompact: destination?.staticData.compact === true };
}
