import { type GuessPly, type GuessResult, guessHit, type MasterGame, scoreGuess } from '@rok/shared';
import { ArrowRight } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Board8 } from '@/boards/Board8';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Panel } from '@/ui/kit/Panel';
import { CoachBubble } from '../layout/CoachBubble';
import { LearnBoardLayout } from '../layout/LearnBoardLayout';
import { RichText } from '../layout/RichText';
import { ExerciseGate } from './ExerciseGate';
import { ActionRow, PhoneFeedback } from './Feedback';
import { LevelResult } from './LevelResult';
import { guessCaption, positionAt, sanOf } from './logic';
import { useBoardReserve } from './useBoardReserve';
import { type ExerciseLevel, useExerciseLevel } from './useExerciseLevel';

const LIME = 'rgb(184 255 60 / 0.85)';
const YELLOW = 'rgb(255 214 90 / 0.8)';

interface Guess {
  ply: number;
  uci: string;
  san: string;
  result: GuessResult;
  caption: string;
}

/** Screen 12: a master game from one side; guess each move, then see what was played. */
export default function GuessScreen({ level }: { level: number }) {
  const ex = useExerciseLevel('guess', level);
  return (
    <ExerciseGate query={ex.query} ready={!!ex.data}>
      {() => (ex.data ? <GuessRun key={ex.round} game={ex.data.game} plies={ex.data.plies} level={level} ex={ex} /> : null)}
    </ExerciseGate>
  );
}

function GuessRun({ game, plies, level, ex }: { game: MasterGame; plies: GuessPly[]; level: number; ex: ExerciseLevel<'guess'> }) {
  const [index, setIndex] = useState(0);
  const [guesses, setGuesses] = useState<Guess[]>([]);
  // The board fits again after the guess, when the prompt and panel change.
  const reserve = useBoardReserve(`${index}:${guesses.length > index}`);
  // After a guess the played move shows first, then the opponent's reply.
  const [replied, setReplied] = useState(false);
  const ply = plies[index];
  const shown = guesses.length > index;
  const before = useMemo(() => positionAt(game.moves, ply?.ply ?? 0), [game.moves, ply]);
  const after = useMemo(() => positionAt(game.moves, (ply?.ply ?? 0) + 1), [game.moves, ply]);
  const reply = useMemo(() => {
    const at = (ply?.ply ?? 0) + 2;
    return at <= game.moves.length ? positionAt(game.moves, at) : null;
  }, [game.moves, ply]);
  useEffect(() => {
    setReplied(false);
    if (!shown || !reply) return;
    const timer = setTimeout(() => setReplied(true), 700);
    return () => clearTimeout(timer);
  }, [shown, reply]);
  if (!ply) return null;
  const guess = guesses[index];
  const points = guesses.reduce((n, g) => n + g.result.points, 0);
  const moveNo = Math.floor(ply.ply / 2) + 1;
  const playedSan = game.moves[ply.ply] ?? '';
  const note = game.notes[ply.ply];
  const last = index + 1 >= plies.length;

  function onMove(move: { from: string; to: string; promotion?: string }): boolean {
    if (shown || !ply) return false;
    const uci = `${move.from}${move.to}${move.promotion ?? ''}`;
    const result = scoreGuess(ply, uci);
    const all = [
      ...guesses,
      {
        ply: ply.ply,
        uci,
        san: sanOf(before.fen, uci),
        result,
        caption: guessCaption(result, playedSan, game.hero, !!note),
      },
    ];
    setGuesses(all);
    if (last) ex.finish(all.filter((g) => guessHit(g.result)).length, plies.length, game.id);
    return true;
  }

  const who = game.hero ?? (game.side === 'white' ? 'White' : 'Black');
  const head = `${who} played [[${moveNo}.${game.side === 'black' ? '..' : ''}${playedSan}]]${guess?.result.label === 'exact' ? '!' : '.'}`;
  const prompt = shown ? `${head} ${note ?? ''}` : `Move ${moveNo}. What would ${who} play? Make your move on the board.`;
  const played = shown ? { from: ply.played.slice(0, 2), to: ply.played.slice(2, 4) } : null;
  const guessed = guess && guess.result.label !== 'exact' ? { from: guess.uci.slice(0, 2), to: guess.uci.slice(2, 4) } : null;

  return (
    <LearnBoardLayout
      eyebrow={`Level ${level}`}
      title="Guess the move"
      summary="Guess the move"
      prompt={
        <div className="flex min-h-0 flex-col gap-3">
          <p className="text-sm font-bold text-muted-foreground">
            {game.title} · {game.place}
          </p>
          {shown && note ? (
            // Phones show the move and keep the game note behind "Why?", so the board and Next keep their room.
            <CoachBubble>
              <PhoneFeedback short={<RichText text={head} />}>
                <RichText text={prompt} className="max-lg:hidden" />
                <RichText text={note} className="lg:hidden" />
              </PhoneFeedback>
            </CoachBubble>
          ) : (
            <CoachBubble text={prompt} />
          )}
        </div>
      }
      board={
        <Board8
          fen={shown ? (replied && reply ? reply.fen : after.fen) : before.fen}
          orientation={game.side}
          movable={shown || ex.outcome ? null : game.side}
          onMove={onMove}
          lastMove={shown ? (replied && reply ? reply.last : played) : before.last}
          arrows={[
            ...(played ? [{ startSquare: played.from, endSquare: played.to, color: LIME }] : []),
            ...(guessed ? [{ startSquare: guessed.from, endSquare: guessed.to, color: YELLOW }] : []),
          ]}
          reserve={reserve}
        />
      }
      panel={
        <>
          {ex.outcome ? (
            <LevelResult skill="guess" level={level} outcome={ex.outcome} onRetry={ex.retry} />
          ) : (
            // Phones get one row, so the board and Next keep their room.
            <Panel className="flex flex-col items-center p-3 text-center max-lg:flex-row max-lg:gap-3 max-lg:py-2 max-lg:text-left">
              <span className="arcade-label text-xs text-muted-foreground">Your score</span>
              <span className="arcade-title text-5xl text-primary max-lg:text-3xl">{points}</span>
              <span className="text-xs font-bold text-muted-foreground">
                {guesses.length > 0 && `of ${guesses.length * 5} so far · `}move {index + 1} of {plies.length}
              </span>
            </Panel>
          )}
          {guesses.length > 0 && (
            <Panel className="flex min-h-0 flex-col gap-1 p-3">
              <span className="arcade-label text-xs text-accent max-lg:hidden">Your guesses</span>
              {/* Phones show the latest guess only (no heading): the list grows every move and would push the page past the window. */}
              <ol className="flex flex-col divide-y-2 divide-ink/40 overflow-y-auto max-lg:[&>li:nth-child(n+2)]:hidden">
                {[...guesses].reverse().map((g) => (
                  <li key={g.ply} className="grid grid-cols-[2rem_3.5rem_1fr_2rem] items-center gap-1 py-1.5 text-xs">
                    <span className="font-extrabold text-muted-foreground">{Math.floor(g.ply / 2) + 1}.</span>
                    <span className="arcade-label text-sm">{g.san}</span>
                    <span className="font-bold text-muted-foreground">{g.caption}</span>
                    <span className={cn('text-right font-extrabold', g.result.points > 0 ? 'text-primary' : 'text-muted-foreground')}>
                      +{g.result.points}
                    </span>
                  </li>
                ))}
              </ol>
            </Panel>
          )}
          {shown && !last && (
            <ActionRow>
              <Button size="lg" onClick={() => setIndex(index + 1)} className="w-full">
                Next move <ArrowRight />
              </Button>
            </ActionRow>
          )}
        </>
      }
    />
  );
}
