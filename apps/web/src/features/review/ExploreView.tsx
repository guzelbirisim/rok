import { Trans, useLingui } from '@lingui/react/macro';
import { type EngineLine, formatEval, type MoveInput, moveToUci, otherSide, type Side, sideOf, toWhiteEval } from '@rok/rules';
import { Chess } from 'chess.js';
import { ArrowLeft, ChevronRight, FlaskConical, Sparkles, Undo2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { type Arrow, Board8 } from '@/boards/Board8';
import { GameFrame } from '@/boards/GameFrame';
import { useEngineLines } from '@/lib/engine/useEngineLines';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { Button } from '@/ui/button';
import { Chip, InfoHint, Panel, Term } from '@/ui/kit';
import { EvalBar } from './EvalBar';
import { type LineMove, lineMoves, moveNumber } from './model';
import { StepButtons } from './parts';
import { useStepKeys, WIDE } from './StepView';
import type { ReviewSearch } from './search';
import type { ReviewModel } from './useReview';

const LINE_ARROWS = ['rgb(184 255 60 / 0.85)', 'rgb(60 224 255 / 0.85)'];
const SHOWN_LINE = 6;

interface Props {
  model: ReviewModel;
  /** Position of the game the exploration starts from. */
  start: number;
  /** Moves to play straight away ("Play it" on the better line). */
  line?: readonly string[];
  go: (search: ReviewSearch, replace?: boolean) => void;
}

/** Screen 22: free moves from a game position, with the engine's two best lines (MultiPV 2). */
export function ExploreView({ model, start, line, go }: Props) {
  const { t } = useLingui();
  const compact = useIsCompact();
  const wide = useMediaQuery(WIDE);
  const base = model.fens[start]!;
  const [moves, setMoves] = useState<string[]>(() => lineMoves(base, line ?? []).map((m) => m.uci));
  const [cursor, setCursor] = useState(moves.length);
  const [flipped, setFlipped] = useState(false);
  useStepKeys(cursor, moves.length, setCursor);

  const played = useMemo(() => lineMoves(base, moves), [base, moves]);
  const { fen, lastMove } = useMemo(() => {
    const chess = new Chess(base);
    let last: { from: string; to: string } | null = null;
    for (const m of played.slice(0, cursor)) last = chess.move(m.san);
    return { fen: chess.fen(), lastMove: last };
  }, [base, played, cursor]);
  const turn = sideOf(new Chess(fen).turn());
  const engine = useEngineLines(fen, { multipv: 2 });
  const orientation = flipped ? otherSide(model.mySide) : model.mySide;

  function onMove(move: MoveInput): boolean {
    const uci = moveToUci(move);
    setMoves([...moves.slice(0, cursor), uci]);
    setCursor(cursor + 1);
    return true;
  }

  const arrows: Arrow[] = engine.lines.slice(0, 2).flatMap((l, i) => {
    const first = l.pv[0];
    return first ? [{ startSquare: first.slice(0, 2), endSquare: first.slice(2, 4), color: LINE_ARROWS[i]! }] : [];
  });
  const top = engine.lines[0];
  const board = (
    <Board8
      fen={fen}
      orientation={orientation}
      movable="both"
      onMove={onMove}
      lastMove={lastMove}
      arrows={arrows}
      reserve={0}
      className="w-full"
    />
  );
  const back = (
    <Button size="sm" variant="secondary" onClick={() => go({ view: 'step', ply: start })}>
      <Undo2 /> <Trans>Back to the game</Trans>
    </Button>
  );
  const steps = (
    <StepButtons
      ply={cursor}
      last={moves.length}
      go={setCursor}
      onFlip={compact ? undefined : () => setFlipped(!flipped)}
      size={compact ? 'sm' : 'md'}
    />
  );
  const gameMove = model.steps[start];
  const fromMove = moveNumber(start, model.firstMover, model.firstMoveNumber);
  const linePanel = (
    <YourLine gameMove={gameMove ? model.label(start) : null} played={played} cursor={cursor} onPick={setCursor} turn={turn} />
  );
  const lines = (
    <TopLines
      lines={engine.lines}
      status={engine.status}
      error={engine.error}
      retry={engine.retry}
      fen={fen}
      onPlay={(uci) => onMove({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })}
      compact={!wide}
    />
  );
  const chip = (
    <Chip tint="accent" className="min-w-0 shrink self-start whitespace-normal text-xs leading-tight">
      <FlaskConical /> {compact ? <Trans>Exploring</Trans> : <Trans>Exploring · not part of the game</Trans>}
    </Chip>
  );

  if (compact) {
    return <GameFrame board={board} top={chip} bottom={top && <TopLineRow line={top} fen={fen} turn={turn} />} controls={steps} />;
  }

  const boardWithBar = (
    <div className="flex size-full items-stretch gap-2">
      <EvalBar ev={top ? toWhiteEval(top.score, turn) : undefined} orientation={orientation} className="my-1" />
      <div className="min-w-0 flex-1 self-center">{board}</div>
    </div>
  );

  if (wide) {
    return (
      <GameFrame
        className="lg:grid-cols-[minmax(0,1fr)_minmax(20rem,32rem)]"
        board={boardWithBar}
        controls={steps}
        side={
          <div className="flex min-h-0 flex-col gap-3 overflow-y-auto p-1 pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {chip}
              {back}
            </div>
            <h1 className="flex flex-wrap items-baseline gap-x-2">
              <span className="arcade-title text-2xl">
                <Trans>Your line</Trans>
              </span>
              <span className="text-sm font-bold text-muted-foreground">
                <Trans>from move {fromMove}</Trans>
              </span>
            </h1>
            {linePanel}
            {lines}
            <Panel className="flex items-start gap-2 p-3 text-sm font-semibold">
              <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              <span>
                <Trans>
                  Try any move on the board, for either side. The computer shows its two <Term id="top-lines">top lines</Term> from here,
                  and the arrows show their first moves.
                </Trans>
              </span>
            </Panel>
          </div>
        }
      />
    );
  }

  return (
    <GameFrame
      board={boardWithBar}
      top={
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <Button size="icon-sm" variant="secondary" aria-label={t`Back to the game`} onClick={() => go({ view: 'step', ply: start })}>
              <ArrowLeft />
            </Button>
            {chip}
          </div>
          {linePanel}
        </div>
      }
      bottom={lines}
      controls={steps}
    />
  );
}

function YourLine({
  gameMove,
  played,
  cursor,
  onPick,
  turn,
}: {
  gameMove: string | null;
  played: LineMove[];
  cursor: number;
  onPick: (cursor: number) => void;
  turn: 'white' | 'black';
}) {
  const { t } = useLingui();
  return (
    <Panel className="flex flex-wrap items-center gap-1.5 p-2">
      {gameMove && (
        <button
          type="button"
          onClick={() => onPick(0)}
          className="shrink-0 rounded-[9px] border-[3px] border-ink bg-ink px-2 py-1 text-xs font-black text-muted-foreground"
          title={t`The move played in the game`}
        >
          {gameMove}
        </button>
      )}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      {played.length === 0 && (
        <span className="shrink-0 text-xs font-bold text-muted-foreground">
          <Trans>Make a move on the board</Trans>
        </span>
      )}
      {played.map((m, i) => (
        <button
          // biome-ignore lint/suspicious/noArrayIndexKey: a line can repeat a move; its place in the line is the identity
          key={i}
          type="button"
          onClick={() => onPick(i + 1)}
          aria-current={cursor === i + 1 ? 'step' : undefined}
          className={cn(
            'shrink-0 rounded-[9px] border-[3px] border-ink px-2 py-1 text-xs font-black',
            cursor === i + 1 ? 'bg-accent text-ink' : i < cursor ? 'bg-surface-2 text-foreground' : 'bg-ink text-muted-foreground',
          )}
        >
          {m.label}
        </button>
      ))}
      <span className="shrink-0 pl-1 text-xs font-bold text-muted-foreground">
        {turn === 'white' ? <Trans>White to move</Trans> : <Trans>Black to move</Trans>}
      </span>
    </Panel>
  );
}

function TopLineRow({
  line,
  fen,
  turn,
  onPlay,
  active,
}: {
  line: EngineLine;
  fen: string;
  turn: Side;
  onPlay?: () => void;
  active?: boolean;
}) {
  const { t } = useLingui();
  const sans = lineMoves(fen, line.pv.slice(0, SHOWN_LINE))
    .map((m) => m.san)
    .join(' ');
  const firstMove = sans.split(' ')[0];
  const content = (
    <>
      <span className="w-14 shrink-0 rounded-[8px] bg-white px-1.5 py-0.5 text-center text-sm font-black text-ink">
        {formatEval(toWhiteEval(line.score, turn))}
      </span>
      <span className="truncate text-sm font-bold">{sans}</span>
    </>
  );
  if (!onPlay) return <span className="flex min-w-0 items-center gap-2">{content}</span>;
  return (
    <button
      type="button"
      onClick={onPlay}
      className={cn(
        'flex w-full min-w-0 items-center gap-3 rounded-[12px] border-[3px] border-ink px-2 py-1.5 text-left hover:bg-white/6',
        active ? 'bg-surface-3' : 'bg-muted',
      )}
      aria-label={t`Play ${firstMove}`}
    >
      {content}
    </button>
  );
}

function TopLines({
  lines,
  status,
  error,
  retry,
  fen,
  onPlay,
  compact,
}: {
  lines: readonly EngineLine[];
  status: 'loading' | 'thinking' | 'done' | 'error';
  error: string | null;
  retry: () => void;
  fen: string;
  onPlay: (uci: string) => void;
  compact: boolean;
}) {
  const { t } = useLingui();
  const position = new Chess(fen);
  const over = position.isGameOver();
  const turn = sideOf(position.turn());
  const depth = lines[0]?.depth;
  return (
    <Panel className={cn('flex flex-col gap-2', compact ? 'p-2' : 'p-3')}>
      <div className="flex items-center gap-1.5">
        <span className="arcade-label text-xs text-accent">
          <Trans>Engine's top lines</Trans>
        </span>
        <InfoHint title={t`Top lines`}>
          <Trans>
            The two best moves the computer finds here, with what it expects next. The number shows who is ahead, like the bar next to the
            board. Tap a line to play its first move.
          </Trans>
        </InfoHint>
        {depth !== undefined && (
          <span className="ml-auto shrink-0 text-xs font-bold whitespace-nowrap text-muted-foreground">
            <Trans>depth {depth}</Trans>
          </span>
        )}
      </div>
      {status === 'error' ? (
        <div className="flex items-center gap-2 text-sm">
          <span className="min-w-0 flex-1">
            <Trans>The computer stopped: {error}</Trans>
          </span>
          <Button size="sm" variant="secondary" onClick={retry}>
            <Trans>Retry</Trans>
          </Button>
        </div>
      ) : over ? (
        <span className="text-sm font-bold text-muted-foreground">
          <Trans>The game is over in this position.</Trans>
        </span>
      ) : lines.length === 0 ? (
        <span className="text-sm font-bold text-muted-foreground">
          {status === 'loading' ? <Trans>Starting the computer...</Trans> : <Trans>Thinking...</Trans>}
        </span>
      ) : (
        lines
          .slice(0, 2)
          .map((l, i) => (
            <TopLineRow key={l.multipv} line={l} fen={fen} turn={turn} active={i === 0} onPlay={() => l.pv[0] && onPlay(l.pv[0])} />
          ))
      )}
    </Panel>
  );
}
