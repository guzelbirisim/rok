import { fourPlayer } from '@rok/rules';
import {
  FOUR_ARMIES,
  type FourArmy,
  type FourEvent,
  type FourOutcomeView,
  type FourPiece,
  type FourPlayerState,
  type FourReplayAction,
  type ReplayOf,
} from '@rok/shared';

/** One position of a stored 4 Player Chess game, shaped like the live view so the same board and badges show it. */
export interface FourFrame {
  pieces: FourPiece[];
  players: Record<FourArmy, FourPlayerState>;
  /** Null once the game is over. */
  turn: FourArmy | null;
  lastMove: { from: string; to: string } | null;
  outcome: FourOutcomeView | null;
  /** Time left on each army's clock right after this step; null for an untimed game. */
  clocks: Record<FourArmy, number> | null;
  /** The step that led here; null for the start. */
  step: { army: FourArmy; action: FourReplayAction } | null;
  /** Points and eliminations this step brought (walking kings' moves included). */
  events: FourEvent[];
}

const REPLAY_VERSION = 1;

function frameOf(game: fourPlayer.FourGame): Pick<FourFrame, 'pieces' | 'players' | 'turn' | 'lastMove' | 'outcome'> {
  const { status } = fourPlayer.positionOf(game);
  const pieces: FourPiece[] = [];
  game.board.forEach((piece, square) => {
    if (piece)
      pieces.push({ square: fourPlayer.squareName(square), army: piece.army, type: piece.type, live: fourPlayer.isLive(status, piece) });
  });
  const player = (army: FourArmy): FourPlayerState => ({ ...game.players[army], inCheck: fourPlayer.isInCheck(game, army) });
  return {
    pieces,
    players: { red: player('red'), blue: player('blue'), yellow: player('yellow'), green: player('green') },
    turn: game.outcome ? null : game.turn,
    lastMove: game.lastMove && { from: fourPlayer.squareName(game.lastMove.from), to: fourPlayer.squareName(game.lastMove.to) },
    outcome: game.outcome && { ...game.outcome, loser: game.outcome.loser ?? null },
  };
}

/**
 * Every position of a stored game, rebuilt with the rules from its steps, with the clocks worked out from when
 * each step happened: the army on turn spends the time since the last step, and a move adds the increment.
 * Null when the replay is in a format this version can't read.
 */
export function buildFourReplay(replay: ReplayOf<'fourplayer'>): FourFrame[] | null {
  if (replay.version !== REPLAY_VERSION) return null;
  const { variant, empty, timeControl } = replay.start;
  const steps = replay.moves.map((m) => ({ army: m.by as FourArmy, action: m.move.action, rolls: m.move.rolls }));
  const games = fourPlayer.replayGame(variant, empty, steps);
  const clocks: Record<FourArmy, number> | null = timeControl
    ? (Object.fromEntries(FOUR_ARMIES.map((army) => [army, timeControl.initialMs])) as Record<FourArmy, number>)
    : null;
  const frames: FourFrame[] = [{ ...frameOf(games[0]!), clocks: clocks && { ...clocks }, step: null, events: [] }];
  let since = 0;
  replay.moves.forEach((move, i) => {
    const before = games[i]!;
    const after = games[i + 1]!;
    const step = steps[i]!;
    if (clocks && timeControl) {
      clocks[before.turn] = Math.max(0, clocks[before.turn] - (move.at - since));
      if (step.action.type === 'move') clocks[step.army] += timeControl.incrementMs;
    }
    since = move.at;
    frames.push({
      ...frameOf(after),
      clocks: clocks && { ...clocks },
      step: { army: step.army, action: step.action },
      events: after.events.slice(before.events.length),
    });
  });
  return frames;
}
