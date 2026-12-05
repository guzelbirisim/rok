import { chaos } from '@rok/rules';
import {
  CHAOS_FFA_MOVE_MS,
  CHAOS_FFA_SEATS,
  type ChaosFfaCommand,
  type ChaosFfaConfig,
  type ChaosFfaView,
  chaosFfaCommandSchema,
  chaosFfaConfigSchema,
} from '@rok/shared';
import { type Actor, CommandRejected, type Mode, type ModeContext, type SeatSpec } from '../../sessions/types';
import { applyDraft, type ChaosCore, coreResult, coreView, finishDraft, playMove, playRandom, resumeCore, startCore } from '../chaos/core';

type Army = (typeof CHAOS_FFA_SEATS)[number];

export interface ChaosFfaState extends ChaosCore {
  /** When the current move runs out (a random move is played); null during the draft and after the game. */
  deadlineAt: number | null;
  /** Armies that resigned or left during the draft; they are knocked out as the game starts. */
  left: Army[];
}

const LABELS: Record<Army, string> = { red: /*i18n*/ 'Red', blue: /*i18n*/ 'Blue', yellow: /*i18n*/ 'Yellow', green: /*i18n*/ 'Green' };

const armyOf = (actor: Actor | null): Army | null => CHAOS_FFA_SEATS.find((army) => actor?.seatIds.includes(army)) ?? null;

function asArmy(seatId: string): Army {
  const army = CHAOS_FFA_SEATS.find((a) => a === seatId);
  if (!army) throw new Error(`Unknown seat ${seatId}`);
  return army;
}

/** After any change: the draft's leavers are knocked out once the game exists, and the move timer follows the turn. */
function settle(before: ChaosFfaState, after: ChaosFfaState, now: number): ChaosFfaState {
  let game = after.game;
  if (game && !before.game) for (const army of before.left) game = chaos.resign(game, army, 'abandoned');
  const next: ChaosFfaState = { ...after, game };
  if (!game || coreResult(next)) return { ...next, deadlineAt: null };
  const turnChanged =
    !before.game || before.game.position.turn !== game.position.turn || before.game.history.length !== game.history.length;
  return turnChanged || before.deadlineAt === null ? { ...next, deadlineAt: now + CHAOS_FFA_MOVE_MS } : next;
}

/** `army` resigns or leaves: knocked out now, or as the game starts if the draft is still on. */
function knockOut(state: ChaosFfaState, army: Army, reason: 'resigned' | 'abandoned', ctx: ModeContext): ChaosFfaState {
  if (!state.game) {
    if (state.left.includes(army)) return state;
    // Leaving counts as ready, so the others don't wait for an army that is gone.
    const draft = state.draft;
    const entry = draft?.armies[army];
    const withLeaver: ChaosFfaState = {
      ...state,
      left: [...state.left, army],
      draft: draft && entry ? { ...draft, armies: { ...draft.armies, [army]: { ...entry, ready: true } } } : draft,
    };
    const everyoneReady = withLeaver.draft && Object.values(withLeaver.draft.armies).every((a) => a.ready);
    return everyoneReady ? settle(withLeaver, finishDraft(withLeaver, ctx.now), ctx.now) : withLeaver;
  }
  return settle(state, { ...state, game: chaos.resign(state.game, army, reason) }, ctx.now);
}

/**
 * Chaos Free-for-all: 3 or 4 armies on the cross board, turns going clockwise. No clocks: each move
 * has CHAOS_FFA_MOVE_MS, then a random legal move is played. Losing your king, resigning or leaving
 * knocks you out (your pieces become grey stones); the last army standing wins.
 */
export const chaosFfaMode: Mode<ChaosFfaConfig, ChaosFfaState, ChaosFfaCommand, ChaosFfaView> = {
  id: 'chaosffa',
  configSchema: chaosFfaConfigSchema,
  commandSchema: chaosFfaCommandSchema,

  seats: (): SeatSpec[] => CHAOS_FFA_SEATS.map((army) => ({ id: army, team: army, role: 'player', label: LABELS[army], clock: army })),
  minOccupied: () => 3,
  clocks: () => null,

  init(config, occupied, ctx) {
    const armies = CHAOS_FFA_SEATS.filter((army) => occupied.includes(army));
    const state: ChaosFfaState = { ...startCore('ffa', config.mutators, armies, ctx), deadlineAt: null, left: [] };
    return settle({ ...state, game: null }, state, ctx.now);
  },

  // Moves carry their ply; resign and draft commands check their own preconditions.
  ignoresRev: () => true,

  apply(state, actor, command, ctx) {
    const army = armyOf(actor);
    if (!army) throw new CommandRejected('not_your_turn', /*i18n*/ "You're not playing in this game");
    if (coreResult(state)) throw new CommandRejected('conflict', /*i18n*/ 'This game is over');
    switch (command.type) {
      case 'move':
        return { state: settle(state, playMove(state, army, command.id, command.ply, ctx.now), ctx.now) };
      case 'resign':
        if (state.left.includes(army) || (state.game && chaos.armyState(state.game.position, army).out)) {
          throw new CommandRejected('conflict', /*i18n*/ "You're already out of this game");
        }
        return { state: knockOut(state, army, 'resigned', ctx) };
      case 'buy':
      case 'place':
      case 'ready':
        if (state.left.includes(army)) throw new CommandRejected('conflict', /*i18n*/ "You're already out of this game");
        return { state: settle(state, applyDraft(state, army, command, ctx.now), ctx.now) };
    }
  },

  runningClocks: () => [],
  deadline: (state) => state.draft?.deadlineAt ?? state.deadlineAt,
  onDeadline(state, ctx) {
    if (state.draft) return { state: settle(state, finishDraft(state, ctx.now), ctx.now) };
    // A fresh deadline even if (impossibly) no move was found, so the timer never spins.
    const next = settle(state, playRandom(state, ctx.random, ctx.now), ctx.now);
    return { state: next.deadlineAt === state.deadlineAt ? { ...next, deadlineAt: ctx.now + CHAOS_FFA_MOVE_MS } : next };
  },

  onFlag: (state) => ({ state }),

  onAbandon: (state, seatId, ctx) => {
    const army = asArmy(seatId);
    if (state.left.includes(army) || (state.game && chaos.armyState(state.game.position, army).out)) return { state };
    return { state: knockOut(state, army, 'abandoned', ctx) };
  },

  onResume: (state, pausedMs) => ({
    ...state,
    ...resumeCore(state, pausedMs),
    deadlineAt: state.deadlineAt === null ? null : state.deadlineAt + pausedMs,
  }),

  onAdjudicate: (state, result) => ({ ...state, end: result, deadlineAt: null }),

  result: coreResult,

  view: (state, viewer) => ({ ...coreView(state, armyOf(viewer), viewer === null), deadlineAt: state.deadlineAt }),
};
