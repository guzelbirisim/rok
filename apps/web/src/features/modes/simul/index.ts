import { i18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { formatPoints, type SessionViewOf } from '@rok/shared';
import { describeTimeControl } from '../shared/timeControl';
import type { ModeInfo, ModeOffer } from '../types';
import { useSimulBoards } from './boardStore';
import { simulHowTo } from './howTo';

/**
 * The result panel's Replay and Review: the viewer's own board, or the board the host or a spectator
 * has up (the first when they never picked one, as the screen shows it).
 */
function useSimulResultGameId(session: SessionViewOf<'simul'>): string | undefined {
  const picked = useSimulBoards((s) => s.picked[session.id]);
  const game = session.game;
  if (!game) return undefined;
  const seat = game.yourBoard ?? picked;
  const board = game.boards.find((b) => b.seat === seat) ?? game.boards[0];
  if (!board) return undefined;
  // Results stored before boards carried their game id: one game per board with a result, in board order.
  return board.gameId ?? session.gameIds[game.boards.filter((b) => b.outcome?.result).indexOf(board)];
}

export const simulInfo: ModeInfo<'simul'> = {
  useResultGameId: useSimulResultGameId,
  id: 'simul',
  label: msg`Simul`,
  blurb: msg`One player takes on everyone at once`,
  illustration: 'people',
  tint: 'mint',
  seatsLabel: msg`1 v many`,
  start: 'table',
  defaultConfig: { timeControl: null, colors: 'white' },
  describeConfig: (config) => {
    if (!config.timeControl) return msg`No clock`;
    const clock = i18n._(describeTimeControl(config.timeControl));
    return msg`${clock}, host x2`;
  },
  // The host and at least 2 friends (the server's minOccupied).
  minPlayers: () => 3,
  ownsSeats: true,
  groupSeatsByTeam: true,
  teamLabel: (team) => (team === 'host' ? msg`Host` : msg`Friends`),
  teamTint: (team) => (team === 'host' ? 'yellow' : 'mint'),
  // The final score, "Host 2½ – 1½", in the viewer's language. Older results stored that line in English as the reason.
  reasons: {
    'simul-score': (values) => {
      const host = formatPoints(values.host ?? 0);
      const friends = formatPoints(values.friends ?? 0);
      return msg`Host ${host} – ${friends}`;
    },
  },
  // Untimed boards have no running clock to tell whose turn it is: the host glows while any board
  // waits for them, a friend while their own board does.
  activeSeats: (session, game) =>
    session.status !== 'active'
      ? []
      : game.boards
          .filter((b) => b.outcome === null)
          .map((b) => (b.turn === b.hostColor ? 'host' : b.seat))
          .filter((seat, i, all) => all.indexOf(seat) === i),
  howTo: simulHowTo,
  // Draw offers waiting for this viewer: on any board for the host, on their own board for a friend.
  offers: (session, game, lang) => {
    if (game.role === null || session.status !== 'active') return [];
    const host = game.role === 'host';
    const hostName = session.seats.find((s) => s.id === 'host')?.user?.name ?? lang._(msg`Host`);
    return game.boards
      .filter((b) => (host || b.seat === game.yourBoard) && b.outcome === null && b.drawOffer !== null)
      .filter((b) => (host ? b.drawOffer !== b.hostColor : b.drawOffer === b.hostColor))
      .map((b): ModeOffer<'simul'> => {
        const number = b.number;
        const offerId = b.drawOfferId ?? undefined;
        return {
          key: `draw-${b.seat}-${b.drawOfferId}`,
          kind: 'draw',
          text: host ? lang._(msg`Draw on board ${number}?`) : lang._(msg`${hostName} offers a draw`),
          accept: { type: 'draw', board: b.seat, action: 'accept', offerId },
          decline: { type: 'draw', board: b.seat, action: 'decline', offerId },
        };
      });
  },
};
