import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { DAILY_MAX_MOVES, type DailyLeaderboard, QUEST_STAR_MOVES } from '@rok/shared';
import { useQuery } from '@tanstack/react-query';
import { TRPCClientError } from '@trpc/client';
import type { ReactNode } from 'react';
import { discordRoom } from '@/lib/discord';
import { levelName } from '@/lib/engine/levels';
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
import { budgetTicks, type PartyCounts, type PartyRow, type PartyState } from './quest';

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

const STATE_CHIP: Record<PartyState, { label: MessageDescriptor; tint?: 'primary' | 'warning' }> = {
  clear: { label: msg({ message: 'Clear', context: 'quest cleared' }), tint: 'primary' },
  missed: { label: msg`Missed`, tint: 'warning' },
  playing: { label: msg`In play` },
};

/** Rows Today's party lists; the rest is a count. */
const PARTY_SHOWN = 6;

/** "Today's party": who cleared it, who missed it and who is still playing. Results stay hidden until you finish. */
export function PartyPanel({
  rows,
  counts,
  revealed,
  className,
}: {
  rows: PartyRow[];
  counts: PartyCounts;
  revealed: boolean;
  className?: string;
}) {
  const { t } = useLingui();
  const total = counts.cleared + counts.missed + counts.playing;
  const rest = total - Math.min(PARTY_SHOWN, rows.length);
  return (
    <Panel className={cn('flex flex-col gap-3 p-4', className)}>
      <PanelLabel>
        <Trans>Today's party</Trans>
        <InfoHint title={t`Today's party`}>
          <Trans>Everyone here plays the same quest today. You see who cleared it now, and their moves once you finish yours.</Trans>
        </InfoHint>
      </PanelLabel>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          <Trans>Nobody else yet. Be the first!</Trans>
        </p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {rows.slice(0, PARTY_SHOWN).map(({ user, state }) => (
            <li key={user.id} className="flex min-w-0 items-center gap-3">
              <UserAvatar user={user} size="sm" />
              <span className="min-w-0 flex-1 truncate font-bold">{user.name}</span>
              <Chip tint={STATE_CHIP[state].tint}>{t(STATE_CHIP[state].label)}</Chip>
            </li>
          ))}
        </ul>
      )}
      {total > PARTY_SHOWN && rows.length > 0 && (
        <p className="text-xs font-bold text-muted-foreground">
          <Trans>and {rest} more</Trans>
        </p>
      )}
      {!revealed && rows.length > 0 && (
        <p className="text-xs font-bold text-muted-foreground">
          <Trans>Scores unlock when you clear it</Trans>
        </p>
      )}
    </Panel>
  );
}

/** Avatars of friends who cleared it, plus a short count (phones and the playing screen). */
export function PartyChips({ rows, counts, className }: { rows: PartyRow[]; counts: PartyCounts; className?: string }) {
  const { cleared, playing } = counts;
  if (cleared === 0 && playing === 0) return null;
  const faces = [...rows.filter((r) => r.state === 'clear'), ...rows.filter((r) => r.state === 'playing')];
  return (
    <div className={cn('flex min-w-0 items-center gap-2 text-sm font-bold text-muted-foreground', className)}>
      <span className="flex shrink-0 -space-x-2">
        {faces.slice(0, 4).map((r) => (
          <UserAvatar key={r.user.id} user={r.user} size="xs" className="ring-2 ring-background" />
        ))}
      </span>
      <span className="truncate">
        {cleared > 0 && <Plural value={cleared} one="# cleared it" other="# cleared it" />}
        {cleared > 0 && playing > 0 && ' · '}
        {playing > 0 && <Plural value={playing} one="# playing" other="# playing" />}
      </span>
    </div>
  );
}

/** The bot: face, name, a line under it and its health bar. */
export function BotCard({
  level,
  line,
  health,
  caption,
  thinking = false,
  className,
}: {
  level: number;
  line: string;
  health: number;
  caption?: string;
  thinking?: boolean;
  className?: string;
}) {
  const { t } = useLingui();
  const name = t(levelName(level));
  return (
    <Panel className={cn('flex flex-col gap-3 p-4', className)}>
      <div className="flex min-w-0 items-center gap-3">
        <RobotAvatar level={level} size="sm" thinking={thinking} />
        <div className="flex min-w-0 flex-col">
          <span className="arcade-label line-clamp-2 text-base leading-tight text-foreground">
            <Trans>{name} bot</Trans>
          </span>
          <span className="truncate text-xs font-bold text-muted-foreground">{line}</span>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Meter value={health} tint="pink" label={t`Bot health`} />
        <InfoHint title={t`Bot health`}>
          <Trans>
            How likely the bot is to win, by its own count. Good moves drain it. When it hits the bottom two turns in a row, the bot gives
            up.
          </Trans>
        </InfoHint>
      </div>
      {caption && <span className="text-xs font-bold text-muted-foreground">{caption}</span>}
    </Panel>
  );
}

/** The three star goals. */
export function GoalsPanel({ className }: { className?: string }) {
  const { t } = useLingui();
  const [three, two, one] = QUEST_STAR_MOVES;
  const maxMoves = DAILY_MAX_MOVES;
  return (
    <Panel className={cn('flex flex-col gap-2.5 p-4', className)}>
      <PanelLabel>
        <Trans>Goals</Trans>
        <InfoHint title={t`Stars`}>
          <Trans>
            Win with fewer moves for more stars. Only your own moves count. Not winning by move {maxMoves} means no stars today. Once per
            quest, a safety net stops a move that would throw the win away; using it means 2 stars at most.
          </Trans>
        </InfoHint>
      </PanelLabel>
      {[
        [3, three],
        [2, two],
        [1, one],
      ].map(([stars, moves]) => (
        <div key={stars} className="flex items-center gap-3 text-sm font-bold">
          <Stars value={stars!} size="sm" />
          <Trans>Win in {moves} or fewer</Trans>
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
  const { t } = useLingui();
  const ticks = budgetTicks(used, DAILY_MAX_MOVES, QUEST_STAR_MOVES.slice(0, 2));
  return (
    // biome-ignore lint/a11y/useSemanticElements: a native <meter> can't draw the tick bar
    <span
      role="meter"
      aria-label={t`Moves used`}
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
