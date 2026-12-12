import type { SessionStatus, SessionView } from '@rok/shared';
import { useEffect, useRef } from 'react';
import { track } from '@/lib/telemetry';
import { useGameContext } from '@/lib/telemetry/context';
import { chaosProps, gameEndProps, gameStartProps, pliesOf } from '@/lib/telemetry/play';
import { outcomeFor, viewerTeams } from './outcome';

// Per page load, so remounting the screen (Watch all, a reconnect) never counts a game twice.
const startedIds = new Set<string>();
const endedIds = new Set<string>();

/**
 * game_start when a game the viewer plays in begins (seen starting, or opened before its first move),
 * game_end when the viewer sees it finish, players and spectators alike.
 */
export function useSessionTelemetry(view: SessionView): void {
  const latest = useRef(view);
  latest.current = view;
  const before = useRef<SessionStatus | null>(null);
  const { id, status } = view;
  const over = status === 'finished' || status === 'aborted';
  useGameContext(
    status === 'active' || over ? { phase: over ? 'ended' : 'playing', plies: pliesOf(view.game), startedAt: view.startedAt } : null,
  );

  useEffect(() => {
    const v = latest.current;
    const previous = before.current;
    before.current = status;
    const playing = v.yourSeats.length > 0;
    if (status === 'active' && playing && !startedIds.has(id) && (previous === 'waiting' || pliesOf(v.game) === 0)) {
      startedIds.add(id);
      track('game_start', gameStartProps(v));
      const chaos = chaosProps(v);
      if (chaos) track('chaos', chaos);
      if (v.mode === 'simul' && v.game?.role)
        track('simul', { role: v.game.role, boards: Math.min(16, Math.max(1, v.game.boards.length)) });
    }
    if ((status === 'finished' || status === 'aborted') && previous === 'active' && !endedIds.has(id)) {
      endedIds.add(id);
      const outcome = outcomeFor(v);
      if (outcome) track('game_end', gameEndProps(v, outcome));
    }
  }, [id, status]);

  // A pending flag nobody answered: at the deadline the server takes the win for the deciders.
  const flag = view.flagPending;
  const lastFlag = useRef(flag);
  useEffect(() => {
    const previous = lastFlag.current;
    lastFlag.current = flag;
    const v = latest.current;
    if (!previous || flag || v.serverNow < previous.deadlineAt) return;
    const teams = viewerTeams(v);
    if (previous.decidedBy.some((team) => teams.has(team))) track('keep_playing', { choice: 'take', timeout: true });
  }, [flag]);
}
