import { chaos } from '@rok/rules';
import {
  type ChaosCommand,
  type ChaosDraftView,
  type ChaosFfaCommand,
  type ChaosMoveEntry,
  type ChaosMutators,
  type ChaosReplay,
  chaosLabel,
  type SessionResult,
} from '@rok/shared';
import { CommandRejected } from '../../sessions/types';

/**
 * What Chaos Duel and Free-for-all share: the rolled config, the secret draft, the engine game and
 * the per-viewer projection. Both modes keep this core in their state and add their own timing.
 */

type Army = chaos.ArmyId;

export interface DraftArmy {
  purchase: chaos.Purchase;
  /** Null: auto-placed when the draft ends. */
  placement: chaos.Placed[] | null;
  ready: boolean;
}

export interface Draft {
  deadlineAt: number;
  armies: Partial<Record<Army, DraftArmy>>;
}

export interface ChaosCore {
  config: chaos.ChaosConfig;
  /** The mutators came from "Roll the dice". */
  rolled: boolean;
  /** Everything random about this game (roll, guest swaps, Chess960 drafts) follows from it. */
  seed: number;
  /** Set until every army is ready or the draft time runs out. */
  draft: Draft | null;
  /** The engine game; null during the draft. */
  game: chaos.ChaosGame | null;
  /** 8x8 FEN of the start position, for the replay record; null on the cross board or before the game. */
  startFen: string | null;
  /**
   * Every army as drafted, for the replay record; null without Draft. Absent in games started before
   * replays were recorded.
   */
  placements?: Partial<Record<Army, chaos.Placed[]>> | null;
  /** Parallel to `game.history`: the server played this move for the army (Free-for-all timer). */
  auto: boolean[];
  /** Milliseconds each move took, parallel to `game.history`. */
  moveTimes: number[];
  /** When the side to move got the move (or the game started). */
  turnStartedAt: number;
  /** A result the engine didn't produce: an abort, an adjudication. */
  end: SessionResult | null;
}

type DraftCommand = Extract<ChaosCommand | ChaosFfaCommand, { type: 'buy' | 'place' | 'ready' }>;

/** Salt so rolling the mutators and setting up the board don't read the same random numbers. */
const ROLL_SALT = 0x5eed_c4a0;

/** Rolls (if asked) and sets up a game: straight to play, or into the draft. */
export function startCore(
  format: chaos.ChaosFormat,
  mutators: ChaosMutators | 'roll',
  armies: readonly Army[],
  ctx: { now: number; random(): number },
): ChaosCore {
  const seed = Math.floor(ctx.random() * 0x1_0000_0000);
  const rolled = mutators === 'roll';
  const picked = rolled ? chaos.rollMutators(chaos.seededRandom(seed ^ ROLL_SALT), format) : mutators;
  const config = chaos.createConfig(picked, { format, seed, armies });
  const core: ChaosCore = {
    config,
    rolled,
    seed,
    draft: null,
    game: null,
    startFen: null,
    placements: null,
    auto: [],
    moveTimes: [],
    turnStartedAt: ctx.now,
    end: null,
  };
  if (!config.draft) return begin(core, chaos.newGame(config), ctx.now);
  const draft: Draft = {
    deadlineAt: ctx.now + chaos.DRAFT_SECONDS * 1000,
    armies: Object.fromEntries(config.armies.map((army) => [army, { purchase: {}, placement: null, ready: false }])),
  };
  return { ...core, draft };
}

function begin<S extends ChaosCore>(core: S, game: chaos.ChaosGame, now: number, placements: ChaosCore['placements'] = null): S {
  const startFen = core.config.format === 'duel' ? chaos.toFen(game) : null;
  return { ...core, draft: null, game, startFen, placements, turnStartedAt: now };
}

/** Drops zero counts, so purchases compare and validate cleanly. */
function cleanPurchase(purchase: Record<string, number | undefined>): chaos.Purchase {
  return Object.fromEntries(Object.entries(purchase).filter(([, n]) => n)) as chaos.Purchase;
}

/** The pieces `completed` adds to `bought`, placed on free squares: pawns and men in front, the rest behind. */
function addToPlacement(placement: readonly chaos.Placed[], bought: chaos.Purchase, completed: chaos.Purchase): chaos.Placed[] {
  const result = [...placement];
  const taken = new Set(placement.map((p) => `${p.lane},${p.depth}`));
  for (const [kind, n] of Object.entries(completed) as [chaos.PieceKind, number][]) {
    for (let i = bought[kind] ?? 0; i < n; i++) {
      const depths = chaos.isPawnLike(kind) ? [1, 0] : [0, 1];
      const spot = depths
        .flatMap((depth) => [0, 1, 2, 3, 4, 5, 6, 7].map((lane) => ({ lane, depth })))
        .find((s) => !taken.has(`${s.lane},${s.depth}`));
      if (!spot) break;
      taken.add(`${spot.lane},${spot.depth}`);
      result.push({ ...spot, kind });
    }
  }
  return result;
}

/** An army with its unspent points spent the way the timer would, new pieces placed on free squares (unplaced stays unplaced). */
function completeArmy(entry: DraftArmy): DraftArmy {
  const purchase = chaos.autoComplete(entry.purchase);
  const placement =
    entry.placement &&
    (chaos.validatePlacement(purchase, entry.placement) === null
      ? entry.placement
      : addToPlacement(entry.placement, entry.purchase, purchase));
  return { ...entry, purchase, placement };
}

/** The army an army ends its draft with: topped up, and auto-placed if never placed. */
function finalArmy(core: ChaosCore, army: Army, index: number): chaos.Placed[] {
  const { purchase, placement } = completeArmy(core.draft?.armies[army] ?? { purchase: {}, placement: null, ready: false });
  if (core.config.chess960 !== null) return chaos.shufflePlacement(purchase, chaos.seededRandom(core.seed + index + 1));
  return placement ?? chaos.autoPlace(purchase);
}

/** Ends the draft (everyone ready or time up) and starts the game with every army as drafted. */
export function finishDraft<S extends ChaosCore>(core: S, now: number): S {
  if (!core.draft) return core;
  const placements = Object.fromEntries(core.config.armies.map((army, i) => [army, finalArmy(core, army, i)]));
  return begin(core, chaos.newGame(core.config, placements), now, placements);
}

/** Buy, place or ready for `army`; the game starts once every army is ready. */
export function applyDraft<S extends ChaosCore>(core: S, army: Army, command: DraftCommand, now: number): S {
  const draft = core.draft;
  if (!draft) throw new CommandRejected('conflict', /*i18n*/ 'The draft is over');
  const mine = draft.armies[army];
  if (!mine) throw new CommandRejected('not_your_turn', /*i18n*/ "You're not drafting in this game");
  let next: DraftArmy;
  switch (command.type) {
    case 'buy': {
      const purchase = cleanPurchase(command.purchase);
      const problem = chaos.validatePurchase(purchase, core.config.guests);
      if (problem) throw new CommandRejected('illegal', problem);
      const placement = mine.placement && chaos.validatePlacement(purchase, mine.placement) === null ? mine.placement : null;
      next = { purchase, placement, ready: false };
      break;
    }
    case 'place': {
      if (core.config.chess960 !== null) throw new CommandRejected('conflict', /*i18n*/ 'Chess960 shuffles your pieces for you');
      const problem = command.placement && chaos.validatePlacement(mine.purchase, command.placement);
      if (problem) throw new CommandRejected('illegal', problem);
      next = { ...mine, placement: command.placement, ready: false };
      break;
    }
    case 'ready':
      // Readying with points left spends them, so tapping Ready on an empty army doesn't start with a lone king.
      next = command.ready ? { ...completeArmy(mine), ready: true } : { ...mine, ready: false };
      break;
  }
  const armies = { ...draft.armies, [army]: next };
  const updated = { ...core, draft: { ...draft, armies } };
  return Object.values(armies).every((a) => a.ready) ? finishDraft(updated, now) : updated;
}

/** Plays the engine move `id` for `army`. */
export function playMove<S extends ChaosCore>(core: S, army: Army, id: string, ply: number, now: number): S {
  const game = core.game;
  if (!game) throw new CommandRejected('conflict', /*i18n*/ 'Finish the draft first');
  if (ply !== game.history.length) throw new CommandRejected('stale', /*i18n*/ 'The position changed before your move arrived');
  if (game.position.turn !== army) throw new CommandRejected('not_your_turn', /*i18n*/ "It's not your turn");
  const move = chaos.findMove(game, id);
  if (!move) throw new CommandRejected('illegal', /*i18n*/ "That move isn't allowed");
  return played(core, chaos.play(game, move), false, now);
}

/**
 * The replay record of a game: its config, drafted armies and every move with when it was played.
 * Null before the game starts, and for a drafted game started before placements were kept.
 */
export function coreReplay(core: ChaosCore): ChaosReplay | null {
  if (!core.game || (core.config.draft && !core.placements)) return null;
  let at = 0;
  return {
    version: 1,
    start: { config: core.config, placements: core.placements ?? null },
    moves: core.game.history.map((entry, i) => {
      at += core.moveTimes[i] ?? 0;
      return { by: entry.army, move: entry.id, at };
    }),
  };
}

/** A random legal move for the side to move (the Free-for-all timer), or the core unchanged when there is none. */
export function playRandom<S extends ChaosCore>(core: S, random: () => number, now: number): S {
  const move = core.game && chaos.randomMove(core.game, random);
  return core.game && move ? played(core, chaos.play(core.game, move), true, now) : core;
}

function played<S extends ChaosCore>(core: S, game: chaos.ChaosGame, auto: boolean, now: number): S {
  return { ...core, game, auto: [...core.auto, auto], moveTimes: [...core.moveTimes, now - core.turnStartedAt], turnStartedAt: now };
}

/** Engine outcome reasons as session result reasons: Classic's where they mean the same, else CHAOS_REASONS keys. */
const REASONS: Readonly<Record<chaos.OutcomeReason, string>> = {
  checkmate: 'checkmate',
  stalemate: 'stalemate',
  kingCaptured: 'king-captured',
  explosion: 'explosion',
  hill: 'king-of-the-hill',
  threeChecks: 'three-checks',
  allLost: 'lost-every-piece',
  hordeCaptured: 'horde-captured',
  lastStanding: 'last-standing',
  resigned: 'resign',
  timeout: 'timeout',
  abandoned: 'abandoned',
  fiftyMoves: 'fifty-move',
  repetition: 'threefold',
  bareKings: 'insufficient',
  agreement: 'agreement',
};

export const ABORTED: SessionResult = { kind: 'aborted', winners: [], reason: 'aborted' };

export function coreResult(core: ChaosCore): SessionResult | null {
  if (core.end) return core.end;
  const outcome = core.game?.outcome;
  if (!outcome) return null;
  const reason = REASONS[outcome.reason];
  return outcome.winner ? { kind: 'win', winners: [outcome.winner], reason } : { kind: 'draw', winners: [], reason };
}

/**
 * Who a view is for. `army`: a player still in the game (fogged). `all`: spectators, knocked-out
 * players and everyone once it's over. `blind`: an anonymous viewer of a fogged game in progress,
 * who could be a player peeking, so they see no pieces at all.
 */
type Sight = { kind: 'army'; army: Army } | { kind: 'all' } | { kind: 'blind' };

function sightFor(core: ChaosCore, you: Army | null, anonymous: boolean): Sight {
  const over = coreResult(core) !== null;
  if (over) return { kind: 'all' };
  if (you && !(core.game && chaos.armyState(core.game.position, you).out)) return { kind: 'army', army: you };
  // Drafts are secret from anyone who might be a player, and so is a fogged board.
  return anonymous && (core.config.fog || core.draft) ? { kind: 'blind' } : { kind: 'all' };
}

function blindView(game: chaos.ChaosGame): chaos.ChaosView {
  const view = chaos.viewFor(game, null);
  const geo = chaos.geometryOf(chaos.shapeOf(game.config));
  return {
    ...view,
    fogged: true,
    board: chaos.encodeBoard(
      geo,
      geo.playable.map((ok) => (ok ? 'fog' : null)),
    ),
    armies: view.armies.map((a) => ({ ...a, pocket: null })),
    lastMove: null,
    checks: [],
  };
}

function draftView(core: ChaosCore, draft: Draft, sight: Sight): ChaosDraftView {
  return {
    deadlineAt: draft.deadlineAt,
    budget: chaos.DRAFT_BUDGET,
    pool: chaos.draftPool(core.config.guests),
    placement: core.config.chess960 !== null ? 'shuffled' : 'free',
    armies: core.config.armies.map((army) => {
      const entry = draft.armies[army] ?? { purchase: {}, placement: null, ready: false };
      const hidden = sight.kind === 'blind' || (sight.kind === 'army' && sight.army !== army);
      return {
        army,
        ready: entry.ready,
        hidden,
        purchase: hidden ? null : entry.purchase,
        placement: hidden ? null : entry.placement,
      };
    }),
  };
}

/** The part of the Duel and Free-for-all views they share, for `you` (null: spectator). */
export function coreView(core: ChaosCore, you: Army | null, anonymous: boolean) {
  const sight = sightFor(core, you, anonymous);
  const game = core.game;
  const engineViewer = sight.kind === 'army' ? sight.army : null;
  const board = !game ? null : sight.kind === 'blind' ? blindView(game) : chaos.viewFor(game, engineViewer);
  const history = game ? chaos.historyFor(game, engineViewer) : [];
  const moves: ChaosMoveEntry[] = history.map((entry, i) => ({
    army: entry.army,
    san: sight.kind === 'blind' ? '?' : entry.san,
    auto: core.auto[i] ?? false,
  }));
  const over = coreResult(core) !== null;
  return {
    config: core.config,
    rolled: core.rolled,
    label: chaosLabel(core.config),
    you,
    phase: over ? ('over' as const) : core.draft ? ('draft' as const) : ('play' as const),
    draft: core.draft && !over ? draftView(core, core.draft, sight) : null,
    board,
    moves,
    ply: game?.history.length ?? 0,
    outcome: game?.outcome ?? null,
  };
}

/** Shifts the draft deadline after a restart. */
export function resumeCore<S extends ChaosCore>(core: S, pausedMs: number): S {
  return {
    ...core,
    turnStartedAt: core.turnStartedAt + pausedMs,
    draft: core.draft && { ...core.draft, deadlineAt: core.draft.deadlineAt + pausedMs },
  };
}
