import type { DailyAttemptView } from '@chessdc/shared';
import { Link } from '@tanstack/react-router';
import { Footprints, PlayCircle, Sparkles, Timer } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import type { IllustrationName } from '@/assets/illustrations';
import { Board8 } from '@/boards/Board8';
import { Button } from '@/ui/button';
import { Card } from '@/ui/card';
import { Celebration } from '@/ui/kit/Celebration';
import { Illustration } from '@/ui/kit/Illustration';
import { StatPill } from '@/ui/kit/StatPill';
import { DailyLeaderboard } from './DailyLeaderboard';
import { endingText, formatDuration } from './daily';
import { NextIn } from './NextIn';
import { ShareButton } from './ShareButton';

const CONSOLATION: Record<string, { illustration: IllustrationName; title: string; line: string }> = {
  checkmated: { illustration: 'dizzyFace', title: 'Not today!', line: 'The robot got lucky. Come back tomorrow.' },
  draw: { illustration: 'handshake', title: 'So close!', line: 'A draw does not count, but you held on.' },
  resigned: { illustration: 'raisedHand', title: 'Fair enough', line: 'Tomorrow is a fresh start.' },
  'move-limit': { illustration: 'hourglass', title: 'Out of moves', line: 'You were ahead. Try to finish faster tomorrow.' },
};

interface Props {
  attempt: DailyAttemptView;
  streak: number;
  /** When the next challenge starts (absolute ms). */
  nextAt: number;
  /** Finished just now (celebrate), rather than opened later. */
  fresh: boolean;
}

/** After the daily: the result, share, streak, countdown, replay links and the leaderboard. */
export function DailyResult({ attempt, streak, nextAt, fresh }: Props) {
  const won = attempt.status === 'won';
  const [celebrate, setCelebrate] = useState(fresh && won);
  const consolation = CONSOLATION[attempt.ending ?? 'checkmated'] ?? CONSOLATION.checkmated!;
  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] md:items-start">
        <motion.div
          initial={{ y: 12, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 300, damping: 22 }}
        >
          <Card className="items-center gap-4 p-6 text-center">
            <Illustration name={won ? 'trophy' : consolation.illustration} className="size-24" float />
            <div className="flex flex-col gap-1">
              <span className="font-display text-sm font-semibold tracking-wider text-mode-daily uppercase">Daily #{attempt.number}</span>
              <h1 className="font-display text-3xl font-semibold sm:text-4xl">{won ? 'You did it!' : consolation.title}</h1>
              <p className="text-muted-foreground">
                {won ? endingText(attempt.ending ?? 'checkmate') : `${endingText(attempt.ending ?? 'checkmated')}. ${consolation.line}`}
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <StatPill icon={<Footprints />} value={attempt.playerMoves} label={attempt.playerMoves === 1 ? 'move' : 'moves'} tint="sky" />
              <StatPill icon={<Timer />} value={formatDuration(attempt.timeMs)} tint="grape" />
              {streak > 0 && <StatPill illustration="fire" value={streak} label="day streak" tint="orange" />}
            </div>
            {attempt.shareText && (
              <div className="flex w-full flex-col gap-2 rounded-2xl bg-surface-2 p-3">
                <code className="font-display text-base font-semibold break-words">{attempt.shareText}</code>
                <ShareButton text={attempt.shareText} className="self-center" />
              </div>
            )}
            {attempt.gameId && (
              <div className="grid w-full grid-cols-2 gap-2">
                <Button asChild>
                  <Link to="/games/$id/review" params={{ id: attempt.gameId }}>
                    <Sparkles /> Review
                  </Link>
                </Button>
                <Button variant="secondary" asChild>
                  <Link to="/games/$id" params={{ id: attempt.gameId }}>
                    <PlayCircle /> Replay
                  </Link>
                </Button>
              </div>
            )}
            <NextIn at={nextAt} />
          </Card>
        </motion.div>
        <Card className="items-center p-3">
          <Board8 fen={attempt.fen} orientation={attempt.color} sounds={false} reserve={320} className="w-full" />
        </Card>
      </div>
      <DailyLeaderboard number={attempt.number} />
      <Celebration
        show={celebrate}
        title="Daily won!"
        subtitle={`${attempt.playerMoves} moves in ${formatDuration(attempt.timeMs)}`}
        onDismiss={() => setCelebrate(false)}
        actions={
          <>
            {attempt.shareText && <ShareButton text={attempt.shareText} />}
            <Button variant="secondary" onClick={() => setCelebrate(false)}>
              Nice!
            </Button>
          </>
        }
      />
    </div>
  );
}
