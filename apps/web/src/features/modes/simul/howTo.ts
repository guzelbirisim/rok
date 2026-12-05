import { msg } from '@lingui/core/macro';
import type { ModeHowTo } from '../types';

export const simulHowTo: ModeHowTo = {
  intro: msg`One host plays 2 to 6 friends at the same time, one board per friend. Each board is a normal game of chess.`,
  steps: [
    {
      illustration: 'people',
      title: msg`Sit down`,
      text: msg`The host opens a Simul table and friends take a board. The host starts once at least 2 friends sit.`,
      terms: ['simul'],
    },
    {
      illustration: 'dash',
      title: msg`The host walks round`,
      text: msg`The host moves on one board, then jumps to the next board that waits for them. Boards that wait for the host glow.`,
    },
    {
      illustration: 'chessPawn',
      title: msg`Friends play one game`,
      text: msg`Each friend plays their own board as usual. You can peek at the other boards while you wait.`,
    },
    {
      illustration: 'hourglass',
      title: msg`Clocks`,
      text: msg`With a clock, every board has two. The host's clock on a board only runs while it's the host's move there, and starts with twice the time.`,
      terms: ['flag'],
    },
    {
      illustration: 'trophy',
      title: msg`Score`,
      text: msg`Each board ends on its own: checkmate, resign, out of time or a draw. A win is 1 point, a draw ½. When every board is done, the side with more points wins.`,
      terms: ['checkmate', 'draw'],
    },
  ],
  tips: [
    msg`Host: play solid openings you know well, so each move is quick.`,
    msg`Friends: use the time while the host is away to plan your next move.`,
    msg`Press N to jump to the next board that waits for you.`,
    msg`Host: while a friend thinks, you can already pick your next move on their board (a premove). It plays the moment they reply.`,
  ],
};
