import type { MessageDescriptor } from '@lingui/core';
import { Trans, useLingui } from '@lingui/react/macro';
import { FOUR_ARMIES, type FourArmy, type FourVariant, type GameRecord, type ReplayOf } from '@rok/shared';
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FourPlayerBoard } from '@/boards/FourPlayerBoard';
import { ARMY_COLORS, parseUci } from '@/boards/fourPlayerGeometry';
import { GameFrame } from '@/boards/GameFrame';
import { playerVisual } from '@/features/games/players';
import { CompactReplay, ReplayControls, ReplayResultCard } from '@/features/replay/ReplayKit';
import { ShareActions } from '@/features/replay/ShareActions';
import { useReplayCursor } from '@/features/replay/useReplayCursor';
import { playSound } from '@/lib/sound';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { useSession } from '@/stores/session';
import { formatClock } from '@/ui/kit/clock-format';
import { Panel } from '@/ui/kit/Panel';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import type { ReplayViewProps } from '../types';
import { FourEndBanner } from './FourEndBanner';
import { cornerBadges, eventText } from './FourPlayerGame';
import { endMarksOf } from './fourEnd';
import { fourMoveSound, fourSoundState } from './moveSound';
import { ARMY_NAMES, TEAM_NAMES } from './names';
import { buildFourReplay, type FourFrame } from './replayFrames';

/** Wide enough for the players and the timeline beside the board. */
const WIDE = '(min-width: 1024px)';

/** The army a player sat in, from the stored seats. */
function seatOf(game: GameRecord, userId: string): FourArmy | null {
  const seat = game.meta?.seats?.find((s) => s.player.kind === 'user' && s.player.user.id === userId)?.seat;
  return FOUR_ARMIES.find((army) => army === seat) ?? null;
}

/**
 * A stored 4 Player Chess game, replayed with the rules: the cross board with every army's points, status and
 * clock, step by step, eliminations and the ending included. The viewer's army sits at the bottom.
 */
export function FourPlayerReplay({ game, replay }: ReplayViewProps<'fourplayer'>) {
  const frames = useMemo(() => (replay ? buildFourReplay(replay) : null), [replay]);
  if (!replay || !frames) return <NoReplay game={game} />;
  return <Replay game={game} replay={replay} frames={frames} />;
}

function NoReplay({ game }: { game: GameRecord }) {
  return (
    <div className="mx-auto flex max-w-md flex-col gap-3 pt-2">
      <ReplayResultCard game={game} illustration="fourLeafClover" />
      <Panel className="p-4 text-sm font-bold text-muted-foreground">
        <Trans>This game was saved before 4 Player Chess kept replays, so there are no moves to show.</Trans>
      </Panel>
    </div>
  );
}

const soundStateOf = (index: number, frame: FourFrame) => fourSoundState({ ply: index, pieces: frame.pieces, players: frame.players });

/** One step forward plays the move or check sound, like the live game (the board plays captures); jumps stay quiet. */
function useStepSound(index: number, frame: FourFrame) {
  const previous = useRef({ index, state: soundStateOf(index, frame) });
  useEffect(() => {
    const before = previous.current;
    previous.current = { index, state: soundStateOf(index, frame) };
    if (index !== before.index + 1 || frame.step?.action.type !== 'move') return;
    const sound = fourMoveSound(before.state, previous.current.state);
    if (sound) playSound(sound);
  }, [index, frame]);
}

function Replay({ game, replay, frames }: { game: GameRecord; replay: ReplayOf<'fourplayer'>; frames: FourFrame[] }) {
  const { t, i18n } = useLingui();
  const me = useSession((s) => s.user);
  const playing = useMemo(() => FOUR_ARMIES.filter((army) => !replay.start.empty.includes(army)), [replay.start.empty]);
  const [bottom, setBottom] = useState<FourArmy>(() => (me && seatOf(game, me.id)) || playing[0]!);
  const flip = useCallback(() => setBottom((b) => playing[(playing.indexOf(b) + 1) % playing.length] ?? b), [playing]);
  const cursor = useReplayCursor(frames.length - 1, flip);
  const frame = frames[cursor.index + 1] ?? frames[0]!;
  const compact = useIsCompact();
  const wide = useMediaQuery(WIDE);
  const { variant } = replay.start;
  const endMarks = useMemo(() => endMarksOf(frame.pieces, frame.outcome, frame.lastMove), [frame]);
  useStepSound(cursor.index, frame);

  // The result card's title: who won the whole game, whichever step is shown.
  const final = frames.at(-1)!.outcome;
  const winners = game.meta?.winners ?? final?.winners ?? [];
  const names = new Intl.ListFormat(i18n.locale, { type: 'conjunction' }).format(
    winners.map((w) => {
      const name = TEAM_NAMES[w] ?? (ARMY_NAMES as Record<string, MessageDescriptor | undefined>)[w];
      return name ? t(name) : w;
    }),
  );
  const title =
    game.result === '1/2-1/2' ? t({ message: 'Draw', context: 'game result' }) : winners.length > 0 ? t`${names} won` : undefined;

  const board = (
    <FourPlayerBoard
      pieces={frame.pieces}
      bottom={bottom}
      lastMove={frame.lastMove}
      checked={FOUR_ARMIES.filter((army) => frame.players[army].inCheck)}
      endMarks={endMarks}
      corners={cornerBadges({ variant, players: frame.players, turn: frame.turn, outcome: frame.outcome })}
      reserve={compact ? 16 : 0}
      className={compact ? undefined : 'w-full'}
    />
  );
  if (compact)
    return <CompactReplay board={board} game={game} title={title} controls={<ReplayControls cursor={cursor} onFlip={flip} small />} />;

  const order = [0, 1, 2, 3].map((i) => FOUR_ARMIES[(FOUR_ARMIES.indexOf(bottom) + i) % 4]!).filter((army) => playing.includes(army));
  const row = (size: 'sm' | 'md') => (
    <div className={cn('grid gap-2', size === 'md' ? 'grid-cols-1' : order.length === 3 ? 'grid-cols-3' : 'grid-cols-4')}>
      {order.map((army) => (
        <ArmyRow key={army} army={army} game={game} frame={frame} variant={variant} size={size} />
      ))}
    </div>
  );
  const caption = (
    <div className="flex min-h-9 min-w-0 items-center">
      {frame.outcome ? (
        <FourEndBanner variant={variant} outcome={frame.outcome} players={frame.players} className="w-full" />
      ) : (
        <StepCaption frame={frame} />
      )}
    </div>
  );
  const info = (
    <>
      <ReplayResultCard game={game} title={title} illustration="fourLeafClover" />
      <StepList frames={frames} current={cursor.index} onSelect={cursor.go} className={wide ? 'min-h-0 flex-1' : 'max-h-56'} />
      <ShareActions game={game} chess={false} />
    </>
  );
  return (
    <div className="flex flex-col gap-4">
      <GameFrame
        board={board}
        top={!wide && row('sm')}
        bottom={!wide && caption}
        left={
          wide && (
            <>
              {row('md')}
              {caption}
            </>
          )
        }
        controls={<ReplayControls cursor={cursor} onFlip={flip} />}
        side={wide && info}
      />
      {!wide && <aside className="flex min-w-0 flex-col gap-3">{info}</aside>}
    </div>
  );
}

/** One army in the replay: who played it, their clock at this point and their points. */
function ArmyRow({
  army,
  game,
  frame,
  variant,
  size,
}: {
  army: FourArmy;
  game: GameRecord;
  frame: FourFrame;
  variant: FourVariant;
  size: 'sm' | 'md';
}) {
  const { t } = useLingui();
  const player = game.meta?.seats?.find((s) => s.seat === army)?.player;
  const visual = player ? playerVisual(player) : { name: t(ARMY_NAMES[army]), avatarUrl: '', detail: null };
  const state = frame.players[army];
  const points = state.points;
  const out = state.status !== 'active';
  const onTurn = frame.turn === army;
  const clock = frame.clocks?.[army];
  return (
    <div
      style={{ '--army': ARMY_COLORS[army] } as CSSProperties}
      data-turn={onTurn || undefined}
      className={cn(
        'flex min-w-0 items-center gap-2 rounded-xl border-3 border-ink bg-[color-mix(in_oklab,var(--army)_18%,var(--card))] px-2 py-1',
        'data-turn:shadow-[0_0_0_3px_var(--army)]',
        out && 'opacity-60 grayscale',
        size === 'sm' && 'flex-col gap-0.5 px-1 py-1 text-center',
      )}
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="size-3 shrink-0 rounded-full border-2 border-ink bg-(--army)" aria-hidden />
        {size === 'md' && <UserAvatar user={visual} size="sm" />}
        <span className={cn('truncate font-bold', size === 'sm' ? 'text-xs' : 'text-sm')}>{visual.name}</span>
      </span>
      <span className={cn('flex items-center gap-1.5', size === 'md' && 'ml-auto')}>
        {variant === 'ffa' && <span className="font-display text-sm font-bold tabular-nums">{t`${points} pts`}</span>}
        {clock !== undefined && (
          <span className="rounded-md bg-ink px-1.5 font-display text-xs font-bold text-foreground tabular-nums">{formatClock(clock)}</span>
        )}
      </span>
    </div>
  );
}

/** What the shown step was: "Red h2-h4", "Blue ran out of time", with the points it brought. */
function StepCaption({ frame }: { frame: FourFrame }) {
  const { t } = useLingui();
  if (!frame.step) return <span className="text-sm font-bold text-muted-foreground">{t`Start position`}</span>;
  return (
    <span className="min-w-0 text-sm font-bold">
      <StepText frame={frame} />
    </span>
  );
}

function StepText({ frame }: { frame: FourFrame }) {
  const { t } = useLingui();
  const step = frame.step!;
  const army = t(ARMY_NAMES[step.army]);
  let text: string;
  switch (step.action.type) {
    case 'move': {
      const move = parseUci(step.action.uci);
      // Notation stays as it is in every language.
      text = `${army} ${move ? `${move.from}-${move.to}${move.promotion ? `=${move.promotion.toUpperCase()}` : ''}` : step.action.uci}`;
      break;
    }
    case 'claim':
      text = t`${army} claimed the win`;
      break;
    case 'resign':
      text =
        step.action.reason === 'timeout'
          ? t`${army} ran out of time`
          : step.action.reason === 'abandoned'
            ? t`${army} left the game`
            : t`${army} resigned`;
      break;
  }
  const scores = frame.events.filter((e) => e.kind === 'score');
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
      <span className="size-3 shrink-0 rounded-full border-2 border-ink" style={{ background: ARMY_COLORS[step.army] }} aria-hidden />
      <span>{text}</span>
      {scores.map((e) => (
        <span
          key={`${e.army}-${e.reason}-${e.points}`}
          className="rounded-full px-1.5 text-xs text-zinc-900"
          style={{ background: ARMY_COLORS[e.army] }}
        >
          {/* Points can go to another army, e.g. the last one standing after a claim, so each chip names its army. */}
          {t(eventText(e, t(ARMY_NAMES[e.army])))}
        </span>
      ))}
    </span>
  );
}

/** Every step of the game, numbered; tap one to jump there. */
function StepList({
  frames,
  current,
  onSelect,
  className,
}: {
  frames: FourFrame[];
  current: number;
  onSelect: (index: number) => void;
  className?: string;
}) {
  const { t } = useLingui();
  const listRef = useRef<HTMLOListElement>(null);
  // Scroll only the list itself, like MoveList: scrollIntoView would also scroll the page on phones.
  useEffect(() => {
    const list = listRef.current;
    const step = list?.querySelector(`[data-index="${current}"]`);
    if (!list || !step) return;
    const listBox = list.getBoundingClientRect();
    const stepBox = step.getBoundingClientRect();
    if (stepBox.top < listBox.top) list.scrollTop += stepBox.top - listBox.top;
    else if (stepBox.bottom > listBox.bottom) list.scrollTop += stepBox.bottom - listBox.bottom;
  }, [current]);
  return (
    <Panel className={cn('flex flex-col p-1.5', className)}>
      <ol ref={listRef} aria-label={t`Moves`} className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
        {frames.slice(1).map((frame, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: steps never reorder
          <li key={i}>
            <button
              type="button"
              data-index={i}
              aria-current={i === current ? 'step' : undefined}
              onClick={() => onSelect(i)}
              className="flex w-full min-w-0 items-center gap-1.5 rounded-lg px-2 py-1 text-left text-sm font-bold hover:bg-muted aria-[current]:bg-primary aria-[current]:text-ink"
            >
              <span className="w-7 shrink-0 text-right font-display text-xs text-muted-foreground tabular-nums">{i + 1}</span>
              <StepText frame={frame} />
            </button>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
