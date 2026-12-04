import { chaos } from '@rok/rules';
import { type Color, type MiniBoardState, type MiniSide, type SessionView, SIMUL_HOST_SEAT, type WatchGame } from '@rok/shared';

/** FEN piece placement of a Chaos 8x8 board text, guests as their letters (A C W M D). */
function chaosPlacement(text: string): string {
  const cells = chaos.decodeBoard(chaos.BOARD_8, text);
  const rows: string[] = [];
  for (let rank = 7; rank >= 0; rank--) {
    let row = '';
    let empty = 0;
    for (let file = 0; file < 8; file++) {
      const cell = cells[rank * 8 + file];
      if (!cell || cell === 'fog') {
        empty++;
        continue;
      }
      const letter = chaos.PIECES[cell.kind].letter;
      row += (empty || '') + (cell.army === 'white' ? letter : letter.toLowerCase());
      empty = 0;
    }
    rows.push(row + (empty || ''));
  }
  return rows.join('/');
}
const COLORS: readonly Color[] = ['white', 'black'];

/**
 * The light form of a session for mini boards. It is built from the spectator view (`view(id, null)`),
 * so it can only carry what any spectator already sees: no legal moves, no Bughouse partner hints.
 */
export function watchGameOf(view: SessionView): WatchGame {
  const base = {
    id: view.id,
    status: view.status,
    seats: view.seats.map((s) => ({ id: s.id, team: s.team, label: s.label, user: s.user, clock: s.clock })),
    clocks: view.clocks,
    serverNow: view.serverNow,
    boards: [] as MiniBoardState[],
    four: null as WatchGame['four'],
    result: view.result,
    tournamentId: view.tournamentId,
    createdAt: view.createdAt,
    startedAt: view.startedAt,
  };
  const side = (seats: string[], label?: string): MiniSide => ({
    seats,
    clock: view.clocks && seats[0] ? (view.seats.find((s) => s.id === seats[0])?.clock ?? null) : null,
    ...(label && { label }),
  });

  switch (view.mode) {
    case 'standard':
    case 'handbrain':
    case 'vote': {
      const game = view.game;
      if (game) {
        const computer = 'computer' in game ? game.computer : null;
        // Each side is the team named after its color.
        const sides = Object.fromEntries(
          COLORS.map((c) => [
            c,
            side(
              view.seats.filter((s) => s.team === c).map((s) => s.id),
              c === computer ? 'Computer' : undefined,
            ),
          ]),
        ) as Record<Color, MiniSide>;
        base.boards = [{ fen: game.fen, lastMove: game.lastMove, turn: game.outcome ? null : game.turn, check: game.check, sides }];
      }
      return { ...base, mode: view.mode, config: view.config } as WatchGame;
    }
    case 'bughouse': {
      const game = view.game;
      if (game) {
        base.boards = [game.boards.a, game.boards.b].map((b) => ({
          fen: b.fen,
          lastMove: b.lastMove,
          turn: game.outcome ? null : b.turn,
          check: b.check,
          sides: { white: side([b.seats.white]), black: side([b.seats.black]) },
        }));
      }
      return { ...base, mode: view.mode, config: view.config };
    }
    case 'fourplayer': {
      const game = view.game;
      if (game) {
        const armies = Object.fromEntries(
          Object.entries(game.players).map(([army, p]) => [army, { status: p.status, points: p.points }]),
        ) as NonNullable<WatchGame['four']>['armies'];
        base.four = {
          pieces: game.pieces,
          turn: game.turn,
          lastMove: game.lastMove && { from: game.lastMove.from, to: game.lastMove.to },
          armies,
        };
      }
      return { ...base, mode: view.mode, config: view.config };
    }
    case 'simul': {
      const game = view.game;
      if (game) {
        base.boards = game.boards.map((b) => {
          const host = { seats: [SIMUL_HOST_SEAT], clock: view.clocks ? b.hostClock : null };
          const friend = { seats: [b.seat], clock: view.clocks ? b.friendClock : null };
          return {
            fen: b.fen,
            lastMove: b.lastMove,
            turn: b.outcome ? null : b.turn,
            check: b.check,
            sides: b.hostColor === 'white' ? { white: host, black: friend } : { white: friend, black: host },
          };
        });
      }
      return { ...base, mode: view.mode, config: view.config };
    }
    case 'chaos': {
      // Built from the anonymous view, which hides a fog game's board until it ends (players get this feed too).
      const board = view.game?.board;
      if (board && !board.fogged) {
        const name = (sq: number | null) => (sq === null ? null : chaos.squareName(chaos.BOARD_8, sq));
        const to = name(board.lastMove?.to ?? null);
        base.boards = [
          {
            fen: `${chaosPlacement(board.board)} w - - 0 1`,
            lastMove: to ? { from: name(board.lastMove?.from ?? null), to } : null,
            turn: board.turn === 'white' || board.turn === 'black' ? board.turn : null,
            check: board.checks.length > 0,
            sides: { white: side(['white']), black: side(['black']) },
          },
        ];
      }
      return { ...base, mode: view.mode, config: view.config };
    }
  }
  // A mode without a mini projection yet still lists its players and clocks.
  const other: SessionView = view;
  return { ...base, mode: other.mode, config: other.config } as WatchGame;
}
