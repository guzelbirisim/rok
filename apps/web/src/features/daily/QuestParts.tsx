import { DAILY_MAX_MOVES, type DailyLeaderboard, QUEST_STAR_MOVES } from '@rok/shared';
import { useQuery } from '@tanstack/react-query';
import { TRPCClientError } from '@trpc/client';
import type { ReactNode } from 'react';
import { discordRoom } from '@/lib/discord';
import { RobotAvatar } from '@/lib/engine/RobotAvatar';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session';
import { InfoHint } from '@/ui/kit';
import { Chip } from '@/ui/kit/Chip';
import { Meter } from '@/ui/kit/Meter';
import { Panel } from '@/ui/kit/Panel';
import { Stars } from '@/ui/kit/Stars';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { budgetTicks, type PartyRow, type PartyState } from './quest';

/** How often the party and podium refresh while the screen is open. */
const BOARD_REFRESH_MS = 20_000;

/**
 * Today's board for the party panel and the podium: this Discord server when the activity runs in
 * one, otherwise everyone. A Discord room outside a server (a DM) falls back to everyone.
 */
export function useQuestBoard(number: number | undefined): DailyLeaderboard | undefined {
  const trpc = useTRPC();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const enabled = signedIn && number !== undefined;
  const guild = useQuery({
    ...trpc.daily.leaderboard.queryOptions({ scope: 'guild', number }),
    enabled: enabled && discordRoom !== null,
    refetchInterval: BOARD_REFRESH_MS,
    retry: false,
  });
  const noServer = discordRoom === null || (guild.error instanceof TRPCClientError && guild.error.data?.code === 'PRECONDITION_FAILED');
  const global = useQuery({
    ...trpc.daily.leaderboard.queryOptions({ scope: 'global', number }),
    enabled: enabled && noServer,
    refetchInterval: BOARD_REFRESH_MS,
  });
  return noServer ? global.data : guild.data;
}

/** Small cyan section label, like "Today's party" or "Goals". */
export function PanelLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <h2 className={cn('arcade-label flex items-center gap-1.5 text-sm text-accent', className)}>{children}</h2>;
}

const STATE_CHIP: Record<PartyState, { label: string; tint?: 'primary' | 'warning' }> = {
  clear: { label: 'Clear', tint: 'primary' },
  missed: { label: 'Missed', tint: 'warning' },
  playing: { label: 'In play' },
};

/** "Today's party": who cleared it, who missed it and who is still playing. Results stay hidden until you finish. */
export function PartyPanel({ rows, revealed, className }: { rows: PartyRow[]; revealed: boolean; className?: string }) {
  return (
    <Panel className={cn('flex flex-col gap-3 p-4', className)}>
      <PanelLabel>
        Today's party
        <InfoHint title="Today's party">
          Everyone here plays the same quest today. You see who cleared it now, and their moves once you finish yours.
        </InfoHint>
      </PanelLabel>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nobody else yet. Be the first!</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {rows.slice(0, 6).map(({ user, state }) => (
            <li key={user.id} className="flex min-w-0 items-center gap-3">
              <UserAvatar user={user} size="sm" />
              <span className="min-w-0 flex-1 truncate font-bold">{user.name}</span>
              <Chip tint={STATE_CHIP[state].tint}>{STATE_CHIP[state].label}</Chip>
            </li>
          ))}
        </ul>
      )}
      {!revealed && rows.length > 0 && <p className="text-xs font-bold text-muted-foreground">Scores unlock when you clear it</p>}
    </Panel>
  );
}

/** Avatars of friends who cleared it, plus a short count (phones and the playing screen). */
export function PartyChips({ rows, className }: { rows: PartyRow[]; className?: string }) {
  const cleared = rows.filter((r) => r.state === 'clear');
  const playing = rows.filter((r) => r.state === 'playing');
  if (cleared.length === 0 && playing.length === 0) return null;
  return (
    <div className={cn('flex min-w-0 items-center gap-2 text-sm font-bold text-muted-foreground', className)}>
      <span className="flex shrink-0 -space-x-2">
        {[...cleared, ...playing].slice(0, 4).map((r) => (
          <UserAvatar key={r.user.id} user={r.user} size="xs" className="ring-2 ring-background" />
        ))}
      </span>
      <span className="truncate">
        {cleared.length > 0 && `${cleared.length} cleared it`}
        {cleared.length > 0 && playing.length > 0 && ' · '}
        {playing.length > 0 && `${playing.length} playing`}
      </span>
    </div>
  );
}

/** The bot: face, name, a line under it and its health bar. */
export function BotCard({
  level,
  levelName,
  line,
  health,
  caption,
  thinking = false,
  className,
}: {
  level: number;
  levelName: string;
  line: string;
  health: number;
  caption?: string;
  thinking?: boolean;
  className?: string;
}) {
  return (
    <Panel className={cn('flex flex-col gap-3 p-4', className)}>
      <div className="flex min-w-0 items-center gap-3">
        <RobotAvatar level={level} size="sm" thinking={thinking} />
        <div className="flex min-w-0 flex-col">
          <span className="arcade-label truncate text-base text-foreground">{levelName} bot</span>
          <span className="truncate text-xs font-bold text-muted-foreground">{line}</span>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Meter value={health} tint="pink" label="Bot health" />
        <InfoHint title="Bot health">
          How likely the bot is to win, by its own count. Good moves drain it. When it hits the bottom two turns in a row, the bot gives up.
        </InfoHint>
      </div>
      {caption && <span className="text-xs font-bold text-muted-foreground">{caption}</span>}
    </Panel>
  );
}

/** The three star goals. */
export function GoalsPanel({ className }: { className?: string }) {
  const [three, two, one] = QUEST_STAR_MOVES;
  return (
    <Panel className={cn('flex flex-col gap-2.5 p-4', className)}>
      <PanelLabel>
        Goals
        <InfoHint title="Stars">
          Win with fewer moves for more stars. Only your own moves count. Not winning by move {DAILY_MAX_MOVES} means no stars today.
        </InfoHint>
      </PanelLabel>
      {[
        [3, three],
        [2, two],
        [1, one],
      ].map(([stars, moves]) => (
        <div key={stars} className="flex items-center gap-3 text-sm font-bold">
          <Stars value={stars!} size="sm" />
          Win in {moves} or fewer
        </div>
      ))}
    </Panel>
  );
}

/**
 * The move budget: one thin tick per move, lit as you use them, with a star-colored line where a
 * star is lost (after moves 25 and 40).
 */
export function MoveBudget({ used, className }: { used: number; className?: string }) {
  const ticks = budgetTicks(used, DAILY_MAX_MOVES, QUEST_STAR_MOVES.slice(0, 2));
  return (
    // biome-ignore lint/a11y/useSemanticElements: a native <meter> can't draw the tick bar
    <span
      role="meter"
      aria-label="Moves used"
      aria-valuemin={0}
      aria-valuemax={DAILY_MAX_MOVES}
      aria-valuenow={used}
      className={cn('flex h-5 w-full items-stretch gap-px rounded-[8px] bg-ink p-[3px]', className)}
    >
      {ticks.map((t, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed-length row
          key={i}
          className={cn(
            'flex-1 rounded-[1px]',
            t.used ? (used > QUEST_STAR_MOVES[1] ? 'bg-warning' : 'bg-primary') : 'bg-surface-3',
            t.starLine && 'shadow-[-2px_0_0_var(--star)]',
          )}
        />
      ))}
    </span>
  );
}
