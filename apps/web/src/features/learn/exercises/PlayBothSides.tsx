import { Trans, useLingui } from '@lingui/react/macro';
import { aiLevel, type EngineScore, levelSearch, pickMove } from '@rok/rules';
import { PLAY_BOT_LEVEL, PLAY_MAX_DROP_CP, PLAY_MOVES } from '@rok/shared';
import { Chess } from 'chess.js';
import { ArrowRight, Bot } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Board8 } from '@/boards/Board8';
import { useEngine } from '@/lib/engine/useEngine';
import { Button } from '@/ui/button';
import { Meter } from '@/ui/kit/Meter';
import { Panel } from '@/ui/kit/Panel';
import { CoachBubble } from '../layout/CoachBubble';
import { LearnBoardLayout } from '../layout/LearnBoardLayout';
import { playHeld } from './logic';
import { useBoardReserve } from './useBoardReserve';

const EVAL_DEPTH = 12;
const MATE_CP = 10_000;

type Side = 'white' | 'black';
type Phase = 'eval-start' | 'play' | 'eval-end' | 'done';

const cpOf = (s: EngineScore | undefined) => (!s ? 0 : 'cp' in s ? s.cp : s.mate > 0 ? MATE_CP : -MATE_CP);

/**
 * "Play it from both sides" (spec, Hand-written exercises): 15 moves against the in-browser bot at level 6
 * from the model position, once as each color. A game passes if the eval stays within 50 cp of the start.
 */
export function PlayBothSides({
  fen,
  title,
  wants,
  onDone,
}: {
  fen: string;
  title: string;
  wants: { white: string[]; black: string[] };
  onDone: (held: number) => void;
}) {
  const [side, setSide] = useState<Side>('white');
  const [held, setHeld] = useState(0);
  const [result, setResult] = useState<{ side: Side; held: boolean } | null>(null);

  function finished(ok: boolean) {
    setResult({ side, held: ok });
    setHeld((h) => h + (ok ? 1 : 0));
  }

  function next() {
    if (side === 'white') {
      setSide('black');
      setResult(null);
    } else onDone(held);
  }

  return (
    <PlayGame key={side} fen={fen} side={side} title={title} wants={wants[side]} result={result} onFinished={finished} onNext={next} />
  );
}

function PlayGame({
  fen,
  side,
  title,
  wants,
  result,
  onFinished,
  onNext,
}: {
  fen: string;
  side: Side;
  title: string;
  wants: string[];
  result: { held: boolean } | null;
  onFinished: (held: boolean) => void;
  onNext: () => void;
}) {
  const { t } = useLingui();
  const reserve = useBoardReserve();
  const { engine, status, error, retry } = useEngine();
  const [chess] = useState(() => new Chess(fen));
  const [position, setPosition] = useState(fen);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [phase, setPhase] = useState<Phase>('eval-start');
  const [mine, setMine] = useState(0);
  const start = useRef(0);
  const me = side === 'white' ? 'w' : 'b';

  /** Eval from the player's side. */
  async function evaluate(): Promise<number> {
    const res = await engine.search({ fen: chess.fen(), depth: EVAL_DEPTH });
    if (chess.isCheckmate()) return chess.turn() === me ? -MATE_CP : MATE_CP;
    if (chess.isGameOver()) return 0;
    const cp = cpOf(res.lines[0]?.score);
    return chess.turn() === me ? cp : -cp;
  }

  // Engine work: the starting eval, the bot's replies and the final eval.
  // biome-ignore lint/correctness/useExhaustiveDependencies: driven by phase and position only
  useEffect(() => {
    if (status !== 'ready') return;
    // Searches are short, so a cleaned-up run (dev double effects, a new position) lets its search finish and
    // just ignores the result; aborting a queued search could leave the shared engine waiting.
    let cancelled = false;
    const live = () => !cancelled;
    const run = async () => {
      if (phase === 'eval-start') {
        const cp = await evaluate();
        if (!live()) return;
        start.current = cp;
        setPhase('play');
        return;
      }
      if (phase === 'eval-end') {
        const end = await evaluate();
        if (!live()) return;
        setPhase('done');
        onFinished(playHeld(start.current, end, PLAY_MAX_DROP_CP));
        return;
      }
      if (phase === 'play' && chess.turn() !== me && !chess.isGameOver()) {
        const level = aiLevel(PLAY_BOT_LEVEL);
        const res = await engine.search(levelSearch(level, chess.fen()));
        if (!live()) return;
        const uci = pickMove(res, level);
        if (!uci) return setPhase('eval-end');
        const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        setLastMove({ from: m.from, to: m.to });
        setPosition(chess.fen());
        if (chess.isGameOver()) setPhase('eval-end');
      }
    };
    run().catch((err: unknown) => {
      console.error(err);
    });
    return () => {
      cancelled = true;
    };
  }, [status, phase, position]);

  function onMove(move: { from: string; to: string; promotion?: string }): boolean {
    if (phase !== 'play' || chess.turn() !== me) return false;
    try {
      const m = chess.move(move);
      setLastMove({ from: m.from, to: m.to });
    } catch {
      return false;
    }
    const count = mine + 1;
    setMine(count);
    setPosition(chess.fen());
    if (count >= PLAY_MOVES || chess.isGameOver()) setPhase('eval-end');
    return true;
  }

  const white = side === 'white';
  const reason = error ?? t`unknown error`;
  const plan = wants[0] ?? '';
  const moves = PLAY_MOVES;
  const text =
    status === 'error'
      ? t`The computer didn't start (${reason}).`
      : phase === 'done' && result
        ? result.held
          ? t`Well held! The position stayed about as good as when you started.`
          : white
            ? t`The position slipped. Look again at what White wants and try the plan next time.`
            : t`The position slipped. Look again at what Black wants and try the plan next time.`
        : white
          ? t`You are White. Play ${moves} moves with this plan: ${plan}`
          : t`You are Black. Play ${moves} moves with this plan: ${plan}`;
  const bot = PLAY_BOT_LEVEL;

  return (
    <LearnBoardLayout
      eyebrow={t`Play it from both sides`}
      title={title}
      prompt={
        <div className="flex min-h-0 flex-col gap-3">
          <CoachBubble text={text} />
          <ul className="hidden list-disc pl-5 text-sm font-bold text-muted-foreground lg:block">
            {wants.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      }
      board={
        <Board8
          fen={position}
          orientation={side}
          movable={phase === 'play' && chess.turn() === me ? side : null}
          onMove={onMove}
          lastMove={lastMove}
          reserve={reserve}
        />
      }
      panel={
        <>
          <Panel className="flex flex-col gap-2 p-3">
            <span className="arcade-label flex items-center gap-2 text-xs text-muted-foreground">
              <Bot className="size-4" aria-hidden />{' '}
              {white ? <Trans>Bot level {bot} · playing as White</Trans> : <Trans>Bot level {bot} · playing as Black</Trans>}
            </span>
            <Meter value={mine} max={PLAY_MOVES} label={t`Moves played`} />
            <span className="text-xs font-bold text-muted-foreground">
              {phase === 'eval-start' || phase === 'eval-end' ? (
                <Trans>
                  {mine} of {moves} moves · checking the position…
                </Trans>
              ) : (
                <Trans>
                  {mine} of {moves} moves
                </Trans>
              )}
            </span>
          </Panel>
          {status === 'error' && (
            <Button variant="secondary" onClick={retry} className="w-full">
              <Trans>Try again</Trans>
            </Button>
          )}
          {phase === 'done' && (
            <Button size="lg" onClick={onNext} className="w-full">
              {white ? <Trans>Now as Black</Trans> : <Trans>See your result</Trans>} <ArrowRight />
            </Button>
          )}
        </>
      }
    />
  );
}
