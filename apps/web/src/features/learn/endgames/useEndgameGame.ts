import { i18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { type MoveInput, uciToMove } from '@rok/rules';
import type { EndgameGoal, EndgameReplyView, EndgameSide } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { Chess, type Move } from 'chess.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTRPC } from '@/lib/trpc';
import { type EndgameEnd, judgeBotMove, judgePlayerMove, judgeVerdict } from './endgameRules';

const BOT_DELAY_MS = 350;

export interface EndgameGame {
  fen: string;
  lastMove: { from: string; to: string } | null;
  /** The player's moves so far. */
  moves: number;
  status: 'play' | 'thinking' | 'over';
  end: EndgameEnd | null;
  /** Perfect (tables, tablebase) or strong (engine); null until the server first answered. */
  defense: EndgameReplyView['defense'] | null;
  /** The hint for the current position, as UCI, once asked for. */
  hint: string | null;
  hints: number;
  error: string | null;
  onMove(move: MoveInput): boolean;
  askHint(): void;
}

/**
 * One run against the server's perfect (or strong) defense. The player moves on the board, the server
 * judges the position and answers with the bot's move (`learn.endgames.reply`); `endgameRules` decides
 * when the run is won or lost. If the bot is to move first, it does so right away.
 */
export function useEndgameGame({
  start,
  player,
  goal,
  autoHint = false,
  practice = false,
  onEnd,
}: {
  start: string;
  player: EndgameSide;
  goal: EndgameGoal;
  /** Fetch the hint every turn (the mate drills show it in the coach bubble). */
  autoHint?: boolean;
  /** Practice from the other side can begin in an already lost position. */
  practice?: boolean;
  onEnd?: (end: EndgameEnd, moves: number, hints: number) => void;
}): EndgameGame {
  const trpc = useTRPC();
  const reply = useMutation(trpc.learn.endgames.reply.mutationOptions());
  const [fen, setFen] = useState(start);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [moves, setMoves] = useState(0);
  const [status, setStatus] = useState<EndgameGame['status']>('play');
  const [end, setEnd] = useState<EndgameEnd | null>(null);
  const [defense, setDefense] = useState<EndgameGame['defense']>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [hints, setHints] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const live = useRef(true);
  const counts = useRef({ moves: 0, hints: 0 });
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;
  const { mutateAsync } = reply;

  const finish = useCallback((result: EndgameEnd) => {
    setEnd(result);
    setStatus('over');
    onEndRef.current?.(result, counts.current.moves, counts.current.hints);
  }, []);

  const fetchHint = useCallback(
    async (position: string) => {
      const moves = counts.current.moves;
      const answer = await mutateAsync({ fen: position, mode: 'hint' });
      if (live.current && moves === counts.current.moves) setHint(answer.move);
    },
    [mutateAsync],
  );

  /** The bot plays from `position`; `promoted` when the player's last move was a promotion. */
  const botTurn = useCallback(
    async (position: string, promoted: boolean) => {
      setStatus('thinking');
      setHint(null);
      try {
        const [answer] = await Promise.all([mutateAsync({ fen: position, mode: 'move' }), new Promise((r) => setTimeout(r, BOT_DELAY_MS))]);
        if (!live.current) return;
        setDefense(answer.defense);
        const verdict = judgeVerdict(goal, answer.result, promoted, practice);
        if (verdict && (verdict.won || !answer.move)) return finish(verdict);
        if (!answer.move) return finish({ won: goal === 'hold', text: msg`No moves left.` });
        const board = new Chess(position);
        const move = board.move(uciToMove(answer.move));
        setFen(board.fen());
        setLastMove({ from: move.from, to: move.to });
        // A lost result still shows the bot's punishing move before the run ends.
        if (verdict) return finish(verdict);
        const after = judgeBotMove(goal, board, counts.current.moves, move, practice);
        if (after) return finish(after);
        setStatus('play');
        if (autoHint) void fetchHint(board.fen()).catch(() => undefined);
      } catch (err) {
        if (!live.current) return;
        // The global i18n, read when the error shows: keeps the callback (and the start effect) stable across language changes.
        setError(err instanceof Error ? err.message : i18n._(msg`The bot could not answer.`));
        setStatus('play');
      }
    },
    [goal, practice, autoHint, finish, mutateAsync, fetchHint],
  );

  // Start: the bot first if it is its move, else the first hint.
  useEffect(() => {
    live.current = true;
    const toMove = start.split(' ')[1] === 'w' ? 'white' : 'black';
    if (toMove !== player) void botTurn(start, false);
    else if (autoHint) void fetchHint(start).catch(() => undefined);
    return () => {
      live.current = false;
    };
  }, [start, player, autoHint, botTurn, fetchHint]);

  function onMove(input: MoveInput): boolean {
    if (status !== 'play') return false;
    const board = new Chess(fen);
    let move: Move;
    try {
      move = board.move(input);
    } catch {
      return false;
    }
    setError(null);
    setFen(board.fen());
    setLastMove({ from: move.from, to: move.to });
    counts.current.moves += 1;
    setMoves(counts.current.moves);
    const now = judgePlayerMove(goal, board);
    if (now) finish(now);
    else void botTurn(board.fen(), !!move.promotion);
    return true;
  }

  function askHint() {
    if (status !== 'play' || hint) return;
    counts.current.hints += 1;
    setHints(counts.current.hints);
    void fetchHint(fen).catch(() => setError(i18n._(msg`No hint right now. Try again.`)));
  }

  return { fen, lastMove, moves, status, end, defense, hint, hints, error, onMove, askHint };
}
