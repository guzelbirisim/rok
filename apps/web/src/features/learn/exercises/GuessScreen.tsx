import type { MessageDescriptor } from '@lingui/core';
import { Trans, useLingui } from '@lingui/react/macro';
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
  caption: MessageDescriptor;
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
  const { t, i18n } = useLingui();
  const [index, setIndex] = useState(0);
  const [guesses, setGuesses] = useState<Guess[]>([]);
  // The board fits again after the guess, when the prompt and panel change.
  const reserve = useBoardReserve(`${index}:${guesses.length > index}:${!!ex.outcome}`);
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

  const white = game.side === 'white';
  const hero = game.hero;
  const move = `${moveNo}.${game.side === 'black' ? '..' : ''}${playedSan}`;
  const exact = guess?.result.label === 'exact';
  const head = hero
    ? exact
      ? t`${hero} played [[${move}]]!`
      : t`${hero} played [[${move}]].`
    : white
      ? exact
        ? t`White played [[${move}]]!`
        : t`White played [[${move}]].`
      : exact
        ? t`Black played [[${move}]]!`
        : t`Black played [[${move}]].`;
  const ask = hero
    ? t`Move ${moveNo}. What would ${hero} play? Make your move on the board.`
    : white
      ? t`Move ${moveNo}. What would White play? Make your move on the board.`
      : t`Move ${moveNo}. What would Black play? Make your move on the board.`;
  const prompt = shown ? `${head} ${note ?? ''}` : ask;
  const played = shown ? { from: ply.played.slice(0, 2), to: ply.played.slice(2, 4) } : null;
  const guessed = guess && guess.result.label !== 'exact' ? { from: guess.uci.slice(0, 2), to: guess.uci.slice(2, 4) } : null;
  const possible = guesses.length * 5;
  const number = index + 1;
  const count = plies.length;

  return (
    <LearnBoardLayout
      eyebrow={t`Level ${level}`}
      title={t`Guess the move`}
      summary={t`Guess the move`}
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
              <span className="arcade-label text-xs text-muted-foreground">
                <Trans>Your score</Trans>
              </span>
              <span className="arcade-title text-5xl text-primary max-lg:text-3xl">{points}</span>
              <span className="text-xs font-bold text-muted-foreground">
                {guesses.length > 0 ? (
                  <Trans>
                    of {possible} so far · move {number} of {count}
                  </Trans>
                ) : (
                  <Trans>
                    move {number} of {count}
                  </Trans>
                )}
              </span>
            </Panel>
          )}
          {guesses.length > 0 && (
            // Phones drop the list under the result: the result panel needs the room, and the board would shrink to a stamp.
            <Panel className={cn('flex min-h-0 flex-col gap-1 p-3', ex.outcome && 'max-lg:hidden')}>
              <span className="arcade-label text-xs text-accent max-lg:hidden">
                <Trans>Your guesses</Trans>
              </span>
              {/* Phones show the latest guess only (no heading): the list grows every move and would push the page past the window. */}
              <ol className="flex flex-col divide-y-2 divide-ink/40 overflow-y-auto max-lg:[&>li:nth-child(n+2)]:hidden">
                {[...guesses].reverse().map((g) => (
                  <li key={g.ply} className="grid grid-cols-[2rem_3.5rem_1fr_2rem] items-center gap-1 py-1.5 text-xs">
                    <span className="font-extrabold text-muted-foreground">{Math.floor(g.ply / 2) + 1}.</span>
                    {/* normal-case: notation stays as written (Bxe5, not BXE5). */}
                    <span className="arcade-label text-sm normal-case">{g.san}</span>
                    <span className="font-bold text-muted-foreground">{i18n._(g.caption)}</span>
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
                <Trans>Next move</Trans> <ArrowRight />
              </Button>
            </ActionRow>
          )}
        </>
      }
    />
  );
}
