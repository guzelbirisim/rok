import type { I18n, MessageDescriptor } from '@lingui/core';
import type { GameRecord, ModeCommands, ModeConfigs, ModeId, ModeViews, ReplayOf, SessionViewOf } from '@rok/shared';
import type { ComponentType, ReactNode } from 'react';
import type { IllustrationName } from '@/assets/illustrations';
import type { Rails } from '@/boards/captureTrays';
import type { MoveListProps } from '@/boards/MoveList';
import type { HelpStep } from '@/ui/kit/HelpSheet';
import type { PieceColor } from '@/ui/kit/PlayerChip';
import type { TurnKind } from '@/ui/kit/TurnCue';
import type { Tint } from '@/ui/kit/tints';
import type { BoardTurns } from '../reactions/placement';
import type { ClockPosition } from '../session/clockPosition';
import type { ModeReasons } from '../session/outcome';

/** The mode's settings form, shown in the lobby's setup picker. Controlled: render `value`, report changes. */
export interface SetupFormProps<M extends ModeId> {
  value: ModeConfigs[M];
  onChange: (config: ModeConfigs[M]) => void;
}

/** Renders one seat as the session screen does: avatar, name, clock, turn glow, connection. */
export interface SeatProps {
  seatId: string;
  /**
   * 'bar' for the slim clock bar right above or below the board (name and big digits; the Clock position
   * 'board'), 'lg' for the side columns of wide screens (big clock), 'md' (default) for cards above and below
   * the board, 'sm' for tight spots (PiP, partner boards), 'tile' for a small turn-order tile (name and clock,
   * filled when on turn).
   */
  size?: 'bar' | 'sm' | 'md' | 'lg' | 'tile';
  /** Replaces the name, e.g. "mira + lou" for a team. */
  title?: string;
  /** Replaces the second line (color and whose move), e.g. "4 points". */
  subtitle?: ReactNode;
  /** A bar in the team color at the left, and the turn glow in that color (4 Player Chess). */
  bar?: boolean;
  /** Leaves the clock out: the mode shows it elsewhere (4 Player Chess, in each army's corner). */
  noClock?: boolean;
  className?: string;
}

/** What a GameView hands the screen's frame. Every board goes in with `reserve={0} className="w-full"`. */
export interface FrameSlots {
  board: ReactNode;
  /** Buttons for the player: under the board on phones, at the bottom of the right column on wide screens. */
  controls?: ReactNode;
  /** While previewing a past move, replace the actions or result with a way back to the latest position. */
  backToLive?: () => void;
  /** The game's moves: a list in the right column on wide screens, a one-line strip under the board on phones. */
  moves?: FrameMoves;
  /** Modes with `ownsSeats`: rows right above and below the board (seats, pockets). Shown in both layouts, so pass what each needs. */
  top?: ReactNode;
  bottom?: ReactNode;
  /** Modes with `ownsSeats`, wide screens: the left column (under the game's title) and the right column. */
  left?: ReactNode;
  side?: ReactNode;
  /** Each side's captured pieces (`railsFor(useCaptureTrays(…).trays, bottomColor)`), lying around the board. */
  rails?: Rails;
  /**
   * A single board's orientation on this screen (`BoardTurns`: 0 from White's side, 2 from Black's, quarter turns
   * in 4 Player Chess), so reactions dropped on a square land on the same square for every viewer. Leave it out
   * when the board slot holds more than one board: reactions then stay on its frame.
   */
  boardTurns?: BoardTurns;
}

export interface GameViewProps<M extends ModeId> {
  /** The whole session as this viewer sees it (seats, clocks, status, result). */
  session: SessionViewOf<M>;
  /** `session.game`, never null here. */
  game: ModeViews[M];
  /**
   * Sends a command for this session (the screen adds id and rev). Resolves true when the server
   * accepted it. On rejection the screen shows a toast and it resolves false: roll back optimistic UI.
   */
  send: (command: ModeCommands[M]) => Promise<boolean>;
  /** Seat cards, for modes that place seats themselves (`ownsSeats`). */
  Seat: ComponentType<SeatProps>;
  /** True when the screen lays the game out in three columns (left, board, side); false when stacked (phones). */
  wide: boolean;
  /**
   * The Clock position setting. 'board': each side's seat sits as a slim clock bar right above or below
   * the board (`<Seat size="bar">`), and on wide screens the screen puts its title and the game buttons in
   * the left column. 'panel': the big seat cards in the side columns, the buttons in the right one.
   */
  clocks: ClockPosition;
  /**
   * Lays out the game as a GameFrame that sizes the board to the space actually left, with the game's
   * title, status and result added by the screen. Modes without `ownsSeats` get the seats placed for them;
   * modes with it pass their own `top`/`bottom` (stacked) or `left`/`side` (wide). Return its result from your GameView.
   */
  frame: (slots: FrameSlots) => ReactNode;
}

/** The game's moves for the screen's move list. `current` is the highlighted ply (-1 = start). */
export type FrameMoves = Pick<MoveListProps, 'sans' | 'current' | 'onSelect' | 'blackFirst' | 'firstMoveNumber'>;

/** Picture-in-picture (~400x225): the board, clocks and whose turn it is. Nothing else. */
export interface CompactViewProps<M extends ModeId> {
  session: SessionViewOf<M>;
  game: ModeViews[M];
  /** As in GameViewProps. Nothing is played by hand here, but a premove queued in the full view still plays in PiP. */
  send: (command: ModeCommands[M]) => Promise<boolean>;
  Seat: ComponentType<SeatProps>;
}

/**
 * One step of a "How to play" sheet: an illustration by name, a title, plain text, and optional
 * glossary `terms` shown as tappable chips. No custom icons here, so mode metadata stays component-free.
 */
export type HowToStep = Omit<HelpStep, 'icon'>;

/** A mode's "How to play" sheet: shown from the lobby and the game header, and once automatically. */
export interface ModeHowTo {
  /** One or two sentences: what the mode is and how you win. */
  intro: MessageDescriptor;
  /** 3 to 6 steps: the goal, a turn, the special rule, how it ends. */
  steps: HowToStep[];
  /** Strategy basics for beginners, one short sentence each. */
  tips?: MessageDescriptor[];
}

/**
 * What the app knows about a mode without loading its boards: tiles, pickers, toasts, seats.
 * Lives in `modes/<mode>/index.ts`; keep it free of component imports. Every word players read is a
 * `msg` descriptor (or a function returning one), rendered with `t(…)` from `useLingui()`.
 */
export interface ModeInfo<M extends ModeId> {
  id: M;
  label: MessageDescriptor;
  /** A few words for tiles and pickers. */
  blurb: MessageDescriptor;
  illustration: IllustrationName;
  tint: Tint;
  /** Who plays, for badges: '1v1', '2v2', '4 players', 'Teams'. */
  seatsLabel: MessageDescriptor;
  /** 'challenge': two seats, started by a challenge. 'table': a waiting table people sit at. */
  start: 'challenge' | 'table';
  defaultConfig: ModeConfigs[M];
  /** Short settings summary for lists, e.g. '5+3' or 'No clock'. Called while rendering. */
  describeConfig: (config: ModeConfigs[M]) => MessageDescriptor;
  /** "How to play" for beginners. */
  howTo: ModeHowTo;
  /** Fewest seated players before a table can start (mirror the server's minOccupied). Default: every seat. */
  minPlayers?: (config: ModeConfigs[M]) => number;
  /**
   * True: GameView places every `<Seat>` itself (several boards, four corners).
   * False/absent: the screen shows other teams' seats above the GameView and the viewer's team below.
   */
  ownsSeats?: boolean;
  /** Seats to glow as "their turn". Default: seats whose clock is running. */
  activeSeats?: (session: SessionViewOf<M>, game: ModeViews[M]) => string[];
  /**
   * What the viewer has to do now, for the "your turn" cue: `move`, or `pick` (a Hand and brain brain); null
   * while it isn't up to them. `quiet` skips the chime when another alert already sounds for it. Default:
   * `move` while one of the viewer's seats is active.
   */
  yourTurn?: (session: SessionViewOf<M>, game: ModeViews[M]) => { kind: TurnKind; quiet?: boolean } | null;
  /** Piece color dot shown on a seat card. */
  seatColor?: (seatId: string) => PieceColor | undefined;
  /** Accent for a team's seat cards. Default: a palette by team order. */
  teamTint?: (team: string) => Tint;
  /** Display name of a team ('white' → 'White' by default). */
  teamLabel?: (team: string) => MessageDescriptor;
  /**
   * Seats within a team are interchangeable (a simul's guests): the waiting room shows one
   * card per team with its members and a "Join <team>" button that takes the team's first free seat.
   */
  groupSeatsByTeam?: boolean;
  /** The lobby that offers this mode: '/play' (default) or the Chaos tab ('/chaos'), which has its own setup. */
  home?: 'play' | 'chaos';
  /**
   * Result reasons this mode adds, as the words after "White wins": ``{ explosion: msg`by blowing up the king` }``.
   * A function builds the words from the result's `values` (Simul's score).
   */
  reasons?: ModeReasons;
  /** Whether the result panel offers Rematch for this finished session. Default: always. */
  canRematch?: (session: SessionViewOf<M>) => boolean;
  /** False when the mode's stored games can't be replayed or reviewed on a board: the result panel hides those links. */
  replays?: false;
  /**
   * A hook: the stored game the result panel's Replay and Review open, for modes that store several
   * (Simul: the viewer's own board). Default: the session's first stored game.
   */
  useResultGameId?: (session: SessionViewOf<M>) => string | undefined;
  /**
   * The replay screen for this mode's stored games (`/games/$id`), as a `lazy()` component so the
   * mode's boards load only there. Without it, stored games replay as standard chess from their moves.
   */
  ReplayView?: ComponentType<ReplayViewProps<M>>;
  /**
   * With a `ReplayView`: the stored games are still plain chess (`initialFen` + UCI moves), so the engine
   * Review stays offered (Hand and brain). Modes without a ReplayView are always reviewable.
   */
  reviews?: true;
  /** Words for the status chip instead of "Your move"/"Live" while the game is on, e.g. during a draft; null for the default. */
  statusText?: (session: SessionViewOf<M>, game: ModeViews[M]) => MessageDescriptor | null;
  /**
   * What waits for this viewer's answer or attention: a draw or takeback offer, a partner's call. The
   * screen shows each one over the board with a sound and a glow (a badge in picture-in-picture) and sends
   * `accept`/`decline` when tapped. Text in the page language (`i18n._(msg…)`); an offer without
   * answers is a notice that fades by itself.
   */
  offers?: (session: SessionViewOf<M>, game: ModeViews[M], i18n: I18n) => ModeOffer<M>[];
  /** One line under a waiting table's status (who plays alone in a 2v1), as a `msg` descriptor; null for none. */
  tableNote?: (session: SessionViewOf<M>) => MessageDescriptor | null;
}

/** Kinds of things the screen puts over the board for the viewer; picks the icon and the short PiP badge. */
export type OfferKind = 'draw' | 'undo' | 'rematch' | 'time' | 'team';

/** One offer or request for the viewer (see `ModeInfo.offers`). */
export interface ModeOffer<M extends ModeId> {
  /** Stable while the same offer stands; a new key plays the sound and glow again. */
  key: string;
  kind: OfferKind;
  /** "Mira offers a draw", in the page language. */
  text: string;
  accept?: ModeCommands[M];
  decline?: ModeCommands[M];
}

/** A mode's screens, in `modes/<mode>/views.ts` (export `views`); the registry loads them lazily. */
export interface ModeViewSet<M extends ModeId> {
  SetupForm: ComponentType<SetupFormProps<M>>;
  GameView: ComponentType<GameViewProps<M>>;
  CompactView: ComponentType<CompactViewProps<M>>;
}

/** Everything about one mode: its info plus (lazily loaded) views, as `modeUi()` returns it. */
export type ModeUi<M extends ModeId> = ModeInfo<M> & ModeViewSet<M>;

/**
 * What a mode's `ReplayView` gets: the stored game and its mode's replay data, or null for a game stored
 * before the mode kept one. Build it from `features/replay` (`useReplayCursor`, `ReplayControls`, `ReplayInfo`).
 */
export interface ReplayViewProps<M extends ModeId> {
  game: GameRecord;
  replay: ReplayOf<M> | null;
}
