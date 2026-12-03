import type { ModeCommands, ModeConfigs, ModeId, ModeViews, SessionViewOf } from '@chessdc/shared';
import type { ComponentType, ReactNode } from 'react';
import type { IllustrationName } from '@/assets/illustrations';
import type { MoveListProps } from '@/boards/MoveList';
import type { HelpStep } from '@/ui/kit/HelpSheet';
import type { PieceColor } from '@/ui/kit/PlayerChip';
import type { Tint } from '@/ui/kit/tints';

/** The mode's settings form, shown in the lobby's setup picker. Controlled: render `value`, report changes. */
export interface SetupFormProps<M extends ModeId> {
  value: ModeConfigs[M];
  onChange: (config: ModeConfigs[M]) => void;
}

/** Renders one seat as the session screen does: avatar, name, clock, turn glow, connection. */
export interface SeatProps {
  seatId: string;
  /** 'sm' for tight spots (PiP, four corners), default 'md'. */
  size?: 'sm' | 'md';
  className?: string;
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
  /** Vertical pixels the screen uses outside the GameView; add your own controls and pass it to Board8 `reserve`. */
  reserve: number;
  /**
   * Modes without `ownsSeats`: lays out your board and controls between the seats the screen places,
   * as a GameFrame that sizes the board to the space actually left (no `reserve` needed). Pass the board
   * with `reserve={0} className="w-full"`. `moves` adds the move list: between the seats on wide
   * screens, a scrolling strip under the board on phones. Modes that own their seats ignore it.
   */
  frame: (slots: { board: ReactNode; controls?: ReactNode; moves?: FrameMoves }) => ReactNode;
}

/** The game's moves for the screen's move list. `current` is the highlighted ply (-1 = start). */
export type FrameMoves = Pick<MoveListProps, 'sans' | 'current' | 'onSelect' | 'blackFirst' | 'firstMoveNumber'>;

/** Picture-in-picture (~400x225): the board, clocks and whose turn it is. Nothing else. */
export interface CompactViewProps<M extends ModeId> {
  session: SessionViewOf<M>;
  game: ModeViews[M];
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
  intro: string;
  /** 3 to 6 steps: the goal, a turn, the special rule, how it ends. */
  steps: HowToStep[];
  /** Strategy basics for beginners, one short sentence each. */
  tips?: string[];
}

/**
 * What the app knows about a mode without loading its boards: tiles, pickers, toasts, seats.
 * Lives in `modes/<mode>/index.ts`; keep it free of component imports.
 */
export interface ModeInfo<M extends ModeId> {
  id: M;
  label: string;
  /** A few words for tiles and pickers. */
  blurb: string;
  illustration: IllustrationName;
  tint: Tint;
  /** Who plays, for badges: '1v1', '2v2', '4 players', 'Teams'. */
  seatsLabel: string;
  /** 'challenge': two seats, started by a challenge. 'table': a waiting table people sit at. */
  start: 'challenge' | 'table';
  defaultConfig: ModeConfigs[M];
  /** Short settings summary for lists, e.g. '5+3' or 'No clock'. */
  describeConfig: (config: ModeConfigs[M]) => string;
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
  /** Piece color dot shown on a seat card. */
  seatColor?: (seatId: string) => PieceColor | undefined;
  /** Accent for a team's seat cards. Default: a palette by team order. */
  teamTint?: (team: string) => Tint;
  /** Display name of a team ('white' → 'White' by default). */
  teamLabel?: (team: string) => string;
  /**
   * Seats within a team are interchangeable (vote chess: white-1..8): the waiting room shows one
   * card per team with its members and a "Join <team>" button that takes the team's first free seat.
   */
  groupSeatsByTeam?: boolean;
}

/** A mode's screens, in `modes/<mode>/views.ts` (export `views`); the registry loads them lazily. */
export interface ModeViewSet<M extends ModeId> {
  SetupForm: ComponentType<SetupFormProps<M>>;
  GameView: ComponentType<GameViewProps<M>>;
  CompactView: ComponentType<CompactViewProps<M>>;
}

/** Everything about one mode: its info plus (lazily loaded) views, as `modeUi()` returns it. */
export type ModeUi<M extends ModeId> = ModeInfo<M> & ModeViewSet<M>;
