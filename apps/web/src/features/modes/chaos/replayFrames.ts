import {
  CHAOS_VARIANTS,
  type ChaosGame,
  type ChaosVariant,
  type ChaosView,
  findMove,
  fromFen,
  newGame,
  play,
  viewFor,
} from '@rok/rules/chaos';
import type { ChaosReplay, GameRecord } from '@rok/shared';

export interface ChaosReplayFrames {
  /** frames[0] is the start; frames[i + 1] follows sans[i]. Every frame shows the whole board (no fog). */
  frames: ChaosView[];
  sans: string[];
}

const isVariant = (v: string | undefined): v is ChaosVariant => (CHAOS_VARIANTS as readonly string[]).includes(v ?? '');

/**
 * The first position: the stored config and armies, or (games stored before replays) the record's
 * engine FEN with the variant and fog from its meta.
 */
function startOf(game: GameRecord, replay: ChaosReplay | null): { start: ChaosGame; moves: string[] } {
  if (replay) return { start: newGame(replay.start.config, replay.start.placements ?? undefined), moves: replay.moves.map((m) => m.move) };
  const meta = game.meta?.chaos;
  const variant = isVariant(meta?.variant) ? meta.variant : 'standard';
  return { start: fromFen(game.initialFen, { variant, fog: meta?.fog ?? false }), moves: game.moves };
}

/**
 * Replays a stored Chaos game with the engine, as a spectator sees it: fog lifted, pockets shown.
 * Stops at the first move the engine can't play, so a damaged record still shows what it can.
 */
export function buildChaosReplay(game: GameRecord, replay: ChaosReplay | null): ChaosReplayFrames {
  const { start, moves } = startOf(game, replay);
  let current = start;
  const frames = [viewFor(current, null)];
  for (const id of moves) {
    const move = current.outcome ? null : findMove(current, id);
    if (!move) break;
    current = play(current, move);
    frames.push(viewFor(current, null));
  }
  return { frames, sans: current.history.map((entry) => entry.san) };
}
