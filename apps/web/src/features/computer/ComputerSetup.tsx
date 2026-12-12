import { Trans, useLingui } from '@lingui/react/macro';
import { AI_LEVELS, MAX_AI_LEVEL } from '@rok/rules';
import { useQuery } from '@tanstack/react-query';
import { Play } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';
import { EngineCredit } from '@/lib/engine/EngineCredit';
import { levelName, levelStrength } from '@/lib/engine/levels';
import { levelStyle, RobotAvatar } from '@/lib/engine/RobotAvatar';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { InfoHint, Term } from '@/ui/kit';
import { Panel } from '@/ui/kit/Panel';
import { Stars } from '@/ui/kit/Stars';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { BOT_BLURBS, type BotRecord, botRecords, recordLine } from './bot';
import { CLOCK_CHOICES, type ClockChoice, type ComputerSettings, loadSettings } from './game';

/** Picked options are white with ink text, like the canvas bot picker. */
const SEGMENT =
  'min-h-10 px-2 data-[state=on]:bg-white data-[state=on]:text-ink data-[state=on]:[--press-edge:var(--ink)] data-[state=on]:[--press-depth:2px] [@media(max-height:639px)]:min-h-9 [@media(max-height:639px)]:px-1.5 [@media(max-height:639px)]:text-xs';

/** The bot picker: one card per level, and a panel with the chosen bot and the game options. */
export function ComputerSetup({ onStart }: { onStart: (settings: ComputerSettings) => void }) {
  const { t } = useLingui();
  const [s, setS] = useState(loadSettings);
  const records = useBotRecords();
  const level = s.level;
  const name = t(levelName(level));
  const strength = t(levelStrength(level));
  return (
    <div className="grid gap-5 pt-1 lg:grid-cols-[minmax(0,1fr)_minmax(17rem,20rem)] lg:gap-6">
      <div className="flex min-w-0 flex-col gap-3">
        <header className="flex flex-col">
          <span className="arcade-label text-sm text-accent">
            <Trans>Play the computer</Trans>
          </span>
          <h1 className="arcade-title flex items-center gap-2 text-3xl sm:text-4xl">
            <Trans>Pick a bot</Trans>
            <InfoHint title={t`Which bot?`}>
              <Trans>
                The number under each bot is a rough rating, like the ones chess sites use. Most beginners are around 400 to 800. Start low
                and move up when you win.
              </Trans>
            </InfoHint>
          </h1>
        </header>
        {/* Five across on wide screens keeps all nine bots in two rows, so short windows don't scroll. */}
        <fieldset
          aria-label={t`Bot`}
          className="grid grid-cols-2 gap-x-3 gap-y-4 min-[560px]:grid-cols-3 lg:grid-cols-5 [@media(max-height:639px)]:gap-y-3"
        >
          {AI_LEVELS.map((l) => (
            <BotCard
              key={l.level}
              level={l.level}
              record={records?.get(l.level)}
              selected={s.level === l.level}
              onSelect={() => setS({ ...s, level: l.level })}
              // Two columns on phones: the top bot takes the last row alone, as the boss.
              className={l.level === MAX_AI_LEVEL ? 'max-[559px]:col-span-2' : undefined}
            />
          ))}
        </fieldset>
        <p className="text-sm font-semibold text-muted-foreground">
          <Trans>Stars show your best win against each bot: win in fewer moves for more stars.</Trans>
        </p>
        <EngineCredit />
      </div>

      {/* Short windows (Discord's focused view, 1030x583) tighten the panel so long languages fit without scrolling. */}
      <Panel className="flex flex-col gap-3 self-start p-4 [@media(max-height:639px)]:gap-2 [@media(max-height:639px)]:p-3">
        <div className="flex items-center gap-3">
          <RobotAvatar level={level} size="md" />
          <div className="flex min-w-0 flex-col">
            <h2 className="truncate font-display text-xl leading-tight">{name}</h2>
            <span className="text-sm font-bold text-muted-foreground">
              <Trans>
                Level {level} · {strength}
              </Trans>
            </span>
          </div>
        </div>
        <p className="text-sm font-semibold text-muted-foreground">
          {BOT_BLURBS[level] ? t(BOT_BLURBS[level]) : null} {records ? t(recordLine(records.get(level))) : null}
        </p>

        <Option
          label={t`Play as`}
          info={
            <InfoHint title={t`Play as`}>
              <Trans>White moves first. Random flips a coin for you.</Trans>
            </InfoHint>
          }
        >
          <ToggleGroup
            type="single"
            value={s.color}
            onValueChange={(value) => {
              if (value) setS({ ...s, color: value as ComputerSettings['color'] });
            }}
            className="grid grid-cols-3"
            aria-label={t`Your color`}
          >
            <ToggleGroupItem value="white" className={SEGMENT}>
              <Trans>White</Trans>
            </ToggleGroupItem>
            <ToggleGroupItem value="random" className={SEGMENT}>
              <Trans>Random</Trans>
            </ToggleGroupItem>
            <ToggleGroupItem value="black" className={SEGMENT}>
              <Trans>Black</Trans>
            </ToggleGroupItem>
          </ToggleGroup>
        </Option>

        <Option
          label={t`Clock`}
          info={
            <InfoHint title={t`Clock`}>
              <Trans>
                10+0 gives each side 10 minutes for the whole game. 5+3 gives 5 minutes, plus 3 seconds back after every move (the{' '}
                <Term id="increment">increment</Term>). Run out and you lose on time. None means no rush.
              </Trans>
            </InfoHint>
          }
        >
          <ToggleGroup
            type="single"
            value={s.clock}
            onValueChange={(value) => {
              if (value) setS({ ...s, clock: value as ClockChoice });
            }}
            className="grid grid-cols-3"
            aria-label={t`Clock`}
          >
            {(Object.keys(CLOCK_CHOICES) as ClockChoice[]).map((c) => (
              <ToggleGroupItem key={c} value={c} className={SEGMENT}>
                {c === 'none' ? <Trans>None</Trans> : c}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Option>

        <Option
          label={t`Help`}
          info={
            <InfoHint title={t`Help`}>
              <Trans>
                Hints show an arrow for the move the computer likes best, with a short reason. Takebacks undo your last move and the bot's
                reply, so you can try something else. The game counts how many you used.
              </Trans>
            </InfoHint>
          }
        >
          <ToggleGroup
            type="multiple"
            value={[...(s.hints ? ['hints'] : []), ...(s.takebacks ? ['takebacks'] : [])]}
            onValueChange={(value) => setS({ ...s, hints: value.includes('hints'), takebacks: value.includes('takebacks') })}
            className="grid grid-cols-2"
            aria-label={t`Help`}
          >
            <ToggleGroupItem value="hints" className={SEGMENT}>
              {s.hints ? <Trans>Hints on</Trans> : <Trans>Hints off</Trans>}
            </ToggleGroupItem>
            <ToggleGroupItem value="takebacks" className={SEGMENT}>
              {s.takebacks ? <Trans>Undo on</Trans> : <Trans>Undo off</Trans>}
            </ToggleGroupItem>
          </ToggleGroup>
        </Option>

        {/* Short windows (Discord's focused view during a call) keep Play in sight at the bottom of the screen. */}
        <Button
          size="lg"
          className="sticky bottom-3 z-10 h-auto min-h-14 w-full whitespace-normal py-2 text-balance leading-tight max-lg:hidden [@media(max-height:639px)]:min-h-12 [@media(max-height:639px)]:py-1.5 [@media(max-height:639px)]:text-base"
          onClick={() => onStart(s)}
        >
          <Play /> <Trans>Play {name}</Trans>
        </Button>
      </Panel>
      {/* Phones: the bots and options are long, so Play stays in reach above the tab bar. */}
      <div className="sticky bottom-[calc(var(--shell-bottom)+0.75rem)] z-10 lg:hidden">
        <Button size="lg" className="h-auto min-h-14 w-full whitespace-normal py-2 text-balance leading-tight" onClick={() => onStart(s)}>
          <Play /> <Trans>Play {name}</Trans>
        </Button>
      </div>
    </div>
  );
}

/** Your saved games against the computer, as a record per level. Signed-out players have none. */
function useBotRecords(): Map<number, BotRecord> | null {
  const trpc = useTRPC();
  const signedIn = useSession((s) => s.status === 'signedIn');
  // The newest 100 computer games are plenty to find a best win per bot for a group of friends.
  const games = useQuery({ ...trpc.games.list.queryOptions({ origin: 'computer', limit: 100 }), enabled: signedIn });
  return useMemo(() => (games.data ? botRecords(games.data.items) : null), [games.data]);
}

function BotCard({
  level,
  record,
  selected,
  onSelect,
  className,
}: {
  level: number;
  record: BotRecord | undefined;
  selected: boolean;
  onSelect: () => void;
  className?: string;
}) {
  const { t } = useLingui();
  const beaten = (record?.wins ?? 0) > 0;
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      style={levelStyle(level)}
      className={cn(
        'press-3d arcade-edge relative flex min-w-0 flex-col items-center gap-0.5 rounded-[18px] bg-card px-2 pt-4 pb-2.5 text-center outline-none [--press-depth:5px] focus-visible:ring-4 focus-visible:ring-ring/60 lg:px-1.5 [@media(max-height:639px)]:pt-3 [@media(max-height:639px)]:pb-2',
        selected ? 'bg-(--tint) text-ink' : 'hover:bg-surface-2',
        className,
      )}
    >
      <span className={cn('absolute top-1.5 left-2.5 text-xs font-extrabold', selected ? 'text-ink' : 'text-muted-foreground')}>
        {level}
      </span>
      <RobotAvatar level={level} size="md" fill={selected ? '#ffffff' : undefined} className="size-12 [@media(max-height:639px)]:size-10" />
      {/* Long names (Turkish "Güçlü kulüp oyuncusu") wrap to two even lines instead of being cut off; on the five-column grid
          the letter spacing goes so one long word ("Großmeister") still fits on a line. */}
      <span className="arcade-label line-clamp-2 w-full text-sm text-balance break-words lg:text-xs lg:tracking-normal">
        {t(levelName(level))}
      </span>
      <span className={cn('text-xs font-bold', selected ? 'text-ink' : 'text-muted-foreground')}>{t(levelStrength(level))}</span>
      {beaten ? (
        <Stars value={record?.stars ?? 0} size="sm" />
      ) : (
        <span className={cn('text-[11px] font-bold', selected ? 'text-ink/80' : 'text-muted-foreground')}>
          <Trans>not beaten</Trans>
        </span>
      )}
    </button>
  );
}

function Option({ label, info, children }: { label: string; info: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 [@media(max-height:639px)]:gap-1">
      <span className="flex items-center gap-1.5">
        <span className="arcade-label text-xs text-muted-foreground">{label}</span>
        {info}
      </span>
      {children}
    </div>
  );
}
