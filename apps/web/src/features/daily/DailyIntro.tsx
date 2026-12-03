import type { DailyToday } from '@chessdc/shared';
import { CalendarCheck, Crown, Flag, Footprints, LogIn, Play, Scale, Star } from 'lucide-react';
import type { ReactNode } from 'react';
import { Board8 } from '@/boards/Board8';
import { EngineCredit } from '@/lib/engine/EngineCredit';
import { RobotAvatar } from '@/lib/engine/RobotAvatar';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { Card } from '@/ui/card';
import { Illustration } from '@/ui/kit/Illustration';
import { StatPill } from '@/ui/kit/StatPill';
import { type Tint, tintStyle } from '@/ui/kit/tints';
import { difficultyOf } from './daily';
import { NextIn } from './NextIn';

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
    <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] md:items-start">
      <div className="flex flex-col gap-4">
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
            </span>
          </div>
          <div className="relative flex flex-wrap gap-2">
            <Chip icon={<Scale />}>{today.materialEdge}</Chip>
            <Chip icon={<ColorDot white={today.color === 'white'} />}>You play {today.color}</Chip>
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
          <Rule icon={<Crown />} tint="yellow">
            Checkmate it, or crush it until it gives up
          </Rule>
          <Rule icon={<Footprints />} tint="sky">
            {today.rules.maxMoves} moves max
          </Rule>
          <Rule icon={<Flag />} tint="coral">
            A draw counts as a loss
          </Rule>
          <Rule icon={<CalendarCheck />} tint="mint">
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
          {today.streak > 0 && <StatPill illustration="fire" value={today.streak} label="day streak" tint="orange" />}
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

function Rule({ icon, tint, children }: { icon: ReactNode; tint: Tint; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span
        style={tintStyle(tint)}
        className="grid size-9 shrink-0 place-items-center rounded-xl bg-(--tint) text-background shadow-[0_3px_0_color-mix(in_oklab,var(--tint)_55%,black)] [&_svg]:size-5"
      >
        {icon}
      </span>
      <span className="font-semibold">{children}</span>
    </div>
  );
}
