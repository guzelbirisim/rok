import type { DailyToday } from '@rok/shared';
import { CalendarCheck, Crown, Flag, Footprints, LogIn, Play, Scale, Star } from 'lucide-react';
import type { ReactNode } from 'react';
import { Board8 } from '@/boards/Board8';
import { EngineCredit } from '@/lib/engine/EngineCredit';
import { RobotAvatar } from '@/lib/engine/RobotAvatar';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { Card } from '@/ui/card';
import { InfoHint, Term, TipBanner } from '@/ui/kit';
import { Illustration } from '@/ui/kit/Illustration';
import { type Tint, tintStyle } from '@/ui/kit/tints';
import { difficultyOf } from './daily';
import { NextIn } from './NextIn';
import { StreakPill } from './StreakPill';

interface Props {
  today: DailyToday;
  /** When the next challenge starts (absolute ms). */
  nextAt: number;
  starting: boolean;
  onStart: () => void;
}

/** Today's challenge before you start: what you get, who you face, the rules, and Start. */
export function DailyIntro({ today, nextAt, starting, onStart }: Props) {
  const signedIn = useSession((s) => s.status === 'signedIn');
  const signIn = useSession((s) => s.signIn);
  const difficulty = difficultyOf(today.date);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] md:items-start">
      <div className="flex flex-col gap-4">
        <TipBanner id="daily-first-visit" illustration="calendar">
          Everyone gets this same position today. Win it in as few moves as you can!
        </TipBanner>
        <Card
          style={tintStyle('daily')}
          className="relative gap-4 overflow-hidden border-none bg-[linear-gradient(150deg,color-mix(in_oklab,var(--tint)_80%,white)_0%,var(--tint)_45%,color-mix(in_oklab,var(--tint)_70%,black)_100%)] p-5 text-white sm:p-6"
        >
          <span aria-hidden className="absolute -top-12 -left-8 size-40 rounded-full bg-white/18 blur-sm" />
          <Illustration name="calendar" className="absolute -right-3 -bottom-4 size-28 rotate-6 sm:size-36" float />
          <div className="relative flex flex-col gap-1 pr-24 sm:pr-32">
            <span className="font-display text-sm font-semibold tracking-wider uppercase opacity-90">{difficulty.weekday}</span>
            <h1 className="font-display text-4xl font-semibold [text-shadow:0_2px_0_rgb(0_0_0/0.22)] sm:text-5xl">Daily #{today.number}</h1>
            <span className="flex items-center gap-2 font-display text-lg font-semibold">
              {difficulty.label}
              <Stars count={difficulty.stars} />
              <InfoHint title="Daily difficulty">
                Monday is the easiest: a big lead against a gentle computer. It gets a bit harder every day. Sunday is the boss: a small
                lead against a strong computer.
              </InfoHint>
            </span>
          </div>
          <div className="relative flex flex-wrap items-center gap-2">
            <Chip icon={<Scale />}>{today.materialEdge}</Chip>
            <Chip icon={<ColorDot white={today.color === 'white'} />}>You play {today.color}</Chip>
            <InfoHint title="Your head start">
              You start ahead in <Term id="material">material</Term>, so the position is winning for you. Pieces are worth points: pawn 1,
              knight 3, bishop 3, rook 5, queen 9.
            </InfoHint>
          </div>
        </Card>

        <Card className="flex-row items-center gap-4 p-4">
          <RobotAvatar level={today.level} size="lg" />
          <div className="flex min-w-0 flex-col">
            <span className="text-sm font-semibold text-muted-foreground">You face</span>
            <span className="font-display text-2xl font-semibold">{today.levelName}</span>
            <span className="text-sm text-muted-foreground">
              Computer level {today.level}, {today.levelStrength}
            </span>
          </div>
        </Card>

        <Card className="gap-2 p-4">
          <h2 className="font-display text-lg font-semibold">How to win</h2>
          <Rule
            icon={<Crown />}
            tint="yellow"
            hint={
              <InfoHint title="When it gives up">
                If the computer sees it is losing badly (about 10 pawns behind, or a checkmate coming) on two of its turns in a row, it
                resigns and you win.
              </InfoHint>
            }
          >
            <Term id="checkmate">Checkmate</Term> it, or crush it until it gives up
          </Rule>
          <Rule icon={<Footprints />} tint="sky">
            {today.rules.maxMoves} moves max (only yours count)
          </Rule>
          <Rule icon={<Flag />} tint="coral">
            A <Term id="draw">draw</Term> counts as a loss
          </Rule>
          <Rule
            icon={<CalendarCheck />}
            tint="mint"
            hint={
              <InfoHint title="How the board ranks you">
                Wins come first. Among wins, fewer moves is better, then less thinking time. Your clock only runs on your turn.
              </InfoHint>
            }
          >
            One try a day, fewer moves rank higher
          </Rule>
        </Card>
      </div>

      <div className="flex flex-col items-center gap-4">
        <Card className="w-full items-center p-3">
          <Board8 fen={today.fen} orientation={today.color} sounds={false} reserve={330} className="w-full" />
        </Card>
        {signedIn ? (
          <Button size="lg" className="w-full" onClick={onStart} disabled={starting}>
            <Play /> {starting ? 'Starting...' : "Let's go!"}
          </Button>
        ) : (
          <Button size="lg" variant="discord" className="w-full" onClick={() => signIn()}>
            <LogIn /> Sign in to play
          </Button>
        )}
        <div className="flex flex-wrap items-center justify-center gap-2">
          {today.streak > 0 && <StreakPill streak={today.streak} />}
          <NextIn at={nextAt} />
        </div>
        <EngineCredit />
      </div>
    </div>
  );
}

const WEEK_STARS = [1, 2, 3, 4, 5, 6, 7] as const;

function Stars({ count }: { count: number }) {
  return (
    <span role="img" aria-label={`Difficulty ${count} of 7`} className="inline-flex gap-0.5">
      {WEEK_STARS.map((n) => (
        <Star key={n} className={cn('size-4', n <= count ? 'fill-white text-white' : 'text-white/45')} />
      ))}
    </span>
  );
}

function Chip({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-black/22 px-3 py-1 font-display font-semibold [&_svg]:size-4.5">
      {icon}
      {children}
    </span>
  );
}

function ColorDot({ white }: { white: boolean }) {
  return (
    <span className={cn('inline-block size-3.5 rounded-full ring-2', white ? 'bg-white ring-white/40' : 'bg-zinc-900 ring-white/60')} />
  );
}

function Rule({ icon, tint, hint, children }: { icon: ReactNode; tint: Tint; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span
        style={tintStyle(tint)}
        className="grid size-9 shrink-0 place-items-center rounded-xl bg-(--tint) text-background shadow-[0_3px_0_color-mix(in_oklab,var(--tint)_55%,black)] [&_svg]:size-5"
      >
        {icon}
      </span>
      <span className="font-semibold">{children}</span>
      {hint}
    </div>
  );
}
