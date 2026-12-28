import { msg } from '@lingui/core/macro';
import { othersName } from '../../session/offers';
import { drawOffer } from '../shared/offers';
import { clockText, describeTimeControl } from '../shared/timeControl';
import type { ModeInfo, ModeOffer } from '../types';

export const standardInfo: ModeInfo<'standard'> = {
  id: 'standard',
  label: msg`Classic`,
  blurb: msg`Good old chess, one on one`,
  illustration: 'crossedSwords',
  tint: 'play',
  seatsLabel: msg`1 v 1`,
  start: 'challenge',
  defaultConfig: { timeControl: { initialMs: 10 * 60_000, incrementMs: 0 }, color: 'random', rated: true },
  describeConfig: ({ rated, timeControl }) => {
    if (!rated || !timeControl) return describeTimeControl(timeControl);
    const clock = clockText(timeControl);
    return msg`${clock} · Rated`;
  },
  howTo: {
    intro: msg`Two players, 16 pieces each. Trap the other king so it has no way out, and you win.`,
    steps: [
      {
        illustration: 'crown',
        title: msg`Checkmate wins`,
        text: msg`Attack the other king so it can't escape. That's checkmate, and the game is yours.`,
        terms: ['checkmate'],
      },
      {
        illustration: 'chessPawn',
        title: msg`Take turns`,
        text: msg`White moves first, then you take turns. Tap a piece to see its moves as dots, then tap a dot. Land on an enemy piece to capture it.`,
      },
      {
        illustration: 'crown',
        title: msg`King and queen`,
        text: msg`King: one square in any direction. Queen: as far as she likes in a straight line or diagonally.`,
        terms: ['castling'],
      },
      {
        illustration: 'crossedSwords',
        title: msg`Rook and bishop`,
        text: msg`Rook: as far as it likes, straight up, down or sideways. Bishop: as far as it likes diagonally, so it stays on one color.`,
      },
      {
        illustration: 'dash',
        title: msg`Knight and pawn`,
        text: msg`Knight: an L shape (two squares, then one to the side) and it can jump over pieces. Pawn: one square forward (two on its first move), captures one square diagonally, and turns into a queen (or any piece you pick) on the far side.`,
        terms: ['promotion', 'en-passant'],
      },
      {
        illustration: 'handshake',
        title: msg`Check, draws and time`,
        text: msg`If your king is attacked (check), you must save it. No legal move but not in check is a draw (stalemate). With a clock, running out of time loses.`,
        terms: ['check', 'stalemate', 'draw', 'flag'],
      },
    ],
    tips: [
      msg`Castle early: the king steps two squares toward a rook and the rook hops over, so your king hides behind pawns.`,
      msg`Fight for the middle of the board with your pawns and knights.`,
      msg`Before you move, check what your opponent's last move attacks.`,
      msg`Pieces are worth about: pawn 1, knight 3, bishop 3, rook 5, queen 9.`,
      msg`Rated games change your rating and have no takebacks. Pick Casual to play just for fun.`,
      msg`Misclicked? Tap Undo to ask your friend for a takeback. They can say yes or no.`,
    ],
  },
  activeSeats: (session, game) => (session.status === 'active' ? [game.turn] : []),
  seatColor: (seatId) => (seatId === 'white' || seatId === 'black' ? seatId : undefined),
  offers: (session, game, i18n) => {
    // While a clock that ran out waits for its answer, nothing else counts.
    if (game.you === null || session.status !== 'active' || session.flagPending !== null) return [];
    const name = othersName(session, i18n);
    const offers: ModeOffer<'standard'>[] = [];
    if (game.drawOffer !== null && game.drawOffer !== game.you)
      offers.push(drawOffer(game.drawOfferId, i18n._(msg`${name} offers a draw`)));
    if (game.undoOffer !== null && game.undoOffer !== game.you) {
      const offerId = game.undoOfferId ?? undefined;
      offers.push({
        key: `undo-${game.undoOfferId}`,
        kind: 'undo',
        text: i18n._(msg`${name} wants to undo`),
        accept: { type: 'undo', action: 'accept', offerId },
        decline: { type: 'undo', action: 'decline', offerId },
      });
    }
    return offers;
  },
};
