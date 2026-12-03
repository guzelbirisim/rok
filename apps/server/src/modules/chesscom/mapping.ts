import { parsePgn, positionOutcome, replayMoves } from '@chessdc/rules';
import type {
  ChesscomGameSummary,
  ChesscomPlayer,
  ChesscomTimeClass,
  GameResult,
  PlayerInfo,
  Termination,
  TimeControl,
} from '@chessdc/shared';
import type { NewGameRecord } from '../games/service';
import type { RawGame, RawProfile, RawStats } from './client';

/** Display-cased username: the API returns it lowercased, the profile URL keeps the case. */
export function displayName(profile: RawProfile): string {
  const fromUrl = profile.url.split('/').pop() ?? '';
  return fromUrl.toLowerCase() === profile.username.toLowerCase() ? fromUrl : profile.username;
}

export function toPlayer(profile: RawProfile, stats: RawStats): ChesscomPlayer {
  const ratings: ChesscomPlayer['ratings'] = {};
  const classes: [ChesscomTimeClass, RawStats['chess_rapid']][] = [
    ['rapid', stats.chess_rapid],
    ['blitz', stats.chess_blitz],
    ['bullet', stats.chess_bullet],
    ['daily', stats.chess_daily],
  ];
  for (const [tc, s] of classes) {
    if (s)
      ratings[tc] = { rating: s.last.rating, best: s.best?.rating ?? null, win: s.record.win, loss: s.record.loss, draw: s.record.draw };
  }
  return {
    username: displayName(profile),
    title: profile.title ?? null,
    url: profile.url,
    avatarUrl: profile.avatar ? `/api/chesscom/players/${encodeURIComponent(profile.username)}/avatar` : null,
    joinedAt: profile.joined ? profile.joined * 1000 : null,
    lastOnlineAt: profile.last_online ? profile.last_online * 1000 : null,
    ratings,
    puzzleRushBest: stats.puzzle_rush?.best?.score ?? null,
    tacticsHighest: stats.tactics?.highest?.rating ?? null,
  };
}

const DRAW_CODES: Record<string, Termination> = {
  agreed: 'agreement',
  repetition: 'threefold',
  stalemate: 'stalemate',
  insufficient: 'insufficient',
  '50move': 'fifty-move',
  timevsinsufficient: 'insufficient',
};

const LOSS_CODES: Record<string, Termination> = {
  checkmated: 'checkmate',
  resigned: 'resign',
  timeout: 'timeout',
  abandoned: 'abandoned',
};

/** chess.com reports a code per side ("win", "checkmated", "agreed", ...). */
export function gameOutcome(g: RawGame): { result: GameResult | null; termination: Termination } {
  if (g.white.result === 'win') return { result: '1-0', termination: LOSS_CODES[g.black.result] ?? 'unknown' };
  if (g.black.result === 'win') return { result: '0-1', termination: LOSS_CODES[g.white.result] ?? 'unknown' };
  const draw = DRAW_CODES[g.white.result] ?? DRAW_CODES[g.black.result];
  return draw ? { result: '1/2-1/2', termination: draw } : { result: null, termination: 'unknown' };
}

/** "Italian-Game-Two-Knights-Defense-4.d3" -> "Italian Game Two Knights Defense"; "Indian-Game...4.Bg2" -> "Indian Game" */
export function openingName(ecoUrl: string | undefined): string | null {
  // The slug ends with the moves that reached the position: "-4.d3", "...4.Bg2", "-with-7.Qa4".
  const slug = ecoUrl?.split('/').pop()?.split('...')[0];
  if (!slug) return null;
  const words: string[] = [];
  for (const w of slug.split('-')) {
    if (/^\d/.test(w)) break;
    words.push(w);
  }
  while (words.length && TRAILING_WORDS.includes(words[words.length - 1]!.toLowerCase())) words.pop();
  return words.length ? decodeURIComponent(words.join(' ')) : null;
}

const TRAILING_WORDS = ['with', 'and', 'or'];

export function isImportable(g: RawGame): g is RawGame & { pgn: string } {
  return g.rules === 'chess' && !!g.pgn;
}

export function toGameSummary(g: RawGame, importedId: string | null): ChesscomGameSummary {
  const { result, termination } = gameOutcome(g);
  return {
    url: g.url,
    white: { username: g.white.username, rating: g.white.rating },
    black: { username: g.black.username, rating: g.black.rating },
    result,
    termination,
    timeClass: g.time_class,
    timeControl: g.time_control,
    rated: g.rated ?? false,
    endedAt: g.end_time * 1000,
    eco: (g.pgn && /\[ECO "([A-E]\d\d)"\]/.exec(g.pgn)?.[1]) ?? null,
    opening: openingName(g.eco),
    importable: isImportable(g),
    importedId,
  };
}

/** "180+2" -> 3 min + 2 s; daily games ("1/86400") are untimed here. */
export function parseTimeControl(tc: string): TimeControl | null {
  const m = /^(\d+)(?:\+(\d+))?$/.exec(tc);
  return m ? { initialMs: Number(m[1]) * 1000, incrementMs: Number(m[2] ?? 0) * 1000 } : null;
}

/**
 * Milliseconds spent per move, from the `[%clk h:mm:ss.s]` comments chess.com writes after
 * every move. Null when the clocks don't line up with the moves.
 */
export function moveTimesFromPgn(pgn: string, plies: number, tc: TimeControl | null, whiteStarts: boolean): number[] | null {
  if (!tc) return null;
  const clocks = [...pgn.matchAll(/\[%clk (\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)\]/g)].map((m) =>
    Math.round((Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000),
  );
  if (clocks.length !== plies) return null;
  const previous = [tc.initialMs, tc.initialMs];
  return clocks.map((clock, i) => {
    const side = (i + (whiteStarts ? 0 : 1)) % 2;
    const spent = previous[side]! - clock + tc.incrementMs;
    previous[side] = clock;
    return Math.max(0, spent);
  });
}

function externalPlayer(side: RawGame['white']): PlayerInfo {
  return { kind: 'external', name: side.username, rating: side.rating, site: 'chess.com' };
}

/** A chess.com game as a stored chessdc game owned by `ownerId`. Throws when the PGN can't be read. */
export function toImportedGame(g: RawGame & { pgn: string }, ownerId: string): NewGameRecord {
  const parsed = parsePgn(g.pgn);
  const outcome = gameOutcome(g);
  const position = positionOutcome(replayMoves(parsed.initialFen, parsed.moves).chess);
  const result = outcome.result ?? parsed.result ?? position?.result ?? null;
  const termination = outcome.termination === 'unknown' && position ? position.termination : outcome.termination;
  const tc = parseTimeControl(g.time_control);
  const endedAt = g.end_time * 1000;
  return {
    mode: 'standard',
    origin: 'import',
    white: externalPlayer(g.white),
    black: externalPlayer(g.black),
    timeControl: tc,
    initialFen: parsed.initialFen,
    moves: parsed.moves,
    moveTimes: moveTimesFromPgn(g.pgn, parsed.moves.length, tc, parsed.initialFen.split(' ')[1] !== 'b'),
    result,
    termination: result ? termination : 'aborted',
    source: { site: 'chess.com', url: g.url },
    sessionId: null,
    guildId: null,
    createdAt: endedAt,
    endedAt,
    ownerId,
  };
}
