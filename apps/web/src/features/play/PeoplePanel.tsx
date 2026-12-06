import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { PeopleFilter, PeoplePage, PersonNote, PersonRow, RoomRef } from '@rok/shared';
import { skipToken } from '@tanstack/react-query';
import { useSubscription } from '@trpc/tanstack-react-query';
import { type ReactNode, useRef, useState } from 'react';
import { useTRPC } from '@/lib/trpc';
import { useDebounced } from '@/lib/useDebounced';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { Panel } from '@/ui/kit/Panel';
import { SearchField } from '@/ui/kit/SearchField';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Skeleton } from '@/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { modeInfo } from '../modes/registry';
import { useRoom } from '../room/RoomProvider';

/** Rows per page; "Show more" asks the server for the next page on top. */
const PAGE = 30;
/** The most rows the people feed sends at once (`peopleInputSchema`); past it, search finds the rest. */
const MOST = 200;
/** From this many people a search box helps; below, everyone fits at a glance. */
const SEARCH_FROM = 13;
/** Above this many people the list opens on Free: those are the ones you can challenge. */
const FREE_FIRST_ABOVE = 30;

const NOTES: Record<PersonNote, MessageDescriptor> = {
  challengedYou: msg`Challenged you`,
  challengedByYou: msg`You challenged them`,
  withYou: msg`Playing with you`,
  recent: msg`Played you lately`,
};

/**
 * Everyone else in the room, from the server's `lobby.people` feed: a count, search, Free/Playing/All, the
 * people that matter to you pinned on top, then one page at a time. Shared by the lobby, Chaos duels and the
 * round robin picker; `action` draws each row's button.
 */
export function PeoplePanel({
  room,
  title,
  hint,
  action,
  plain = false,
  className,
}: {
  room: RoomRef;
  title: ReactNode;
  hint?: ReactNode;
  action: (row: PersonRow) => ReactNode;
  /** No panel around it (inside a dialog). */
  plain?: boolean;
  className?: string;
}) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const memberCount = useRoom().snapshot?.memberCount ?? 0;
  const [picked, setPicked] = useState<PeopleFilter | null>(null);
  const filter = picked ?? (memberCount - 1 > FREE_FIRST_ABOVE ? 'free' : 'all');
  const [typed, setTyped] = useState('');
  const query = useDebounced(typed.trim(), 250);
  const [limit, setLimit] = useState(PAGE);
  // A new filter or search starts again from the first page.
  const key = `${filter}|${query}`;
  const [shownKey, setShownKey] = useState(key);
  if (shownKey !== key) {
    setShownKey(key);
    setLimit(PAGE);
  }

  const sub = useSubscription(trpc.lobby.people.subscriptionOptions(memberCount > 0 ? { room, filter, query, limit } : skipToken));
  // Keep the last page on screen while the next one (more rows, another filter) is on its way.
  const last = useRef<PeoplePage | null>(null);
  if (sub.data) last.current = sub.data;
  const page = sub.data ?? last.current;

  const total = page?.counts.all ?? Math.max(0, memberCount - 1);
  const searchable = total >= SEARCH_FROM || typed !== '';
  const rest = page ? page.matching - page.rows.length : 0;

  const filters: { value: PeopleFilter; label: string; count: number | null }[] = [
    { value: 'free', label: t`Free`, count: page?.counts.free ?? null },
    { value: 'playing', label: t`Playing`, count: page?.counts.playing ?? null },
    { value: 'all', label: t`All`, count: page?.counts.all ?? null },
  ];

  const body = (
    <>
      <h2 className="arcade-label flex items-center gap-1.5 text-sm text-accent">
        {title}
        {total > 0 && <Chip aria-label={t`${total} people`}>{total}</Chip>}
        {hint}
      </h2>
      {total === 0 && !page?.pinned.length ? (
        <p className="text-sm font-semibold text-muted-foreground">
          <Trans>Nobody else yet. Invite a friend!</Trans>
        </p>
      ) : (
        <>
          {searchable && (
            <div className="flex flex-col gap-y-3">
              <SearchField value={typed} onChange={setTyped} label={t`Find someone`} />
              <ToggleGroup
                type="single"
                value={filter}
                onValueChange={(v) => v && setPicked(v as PeopleFilter)}
                className="flex flex-wrap gap-2"
                aria-label={t`Show`}
              >
                {filters.map((f) => (
                  <ToggleGroupItem key={f.value} value={f.value} className="min-h-8 gap-1.5 px-2.5 py-1 text-xs">
                    {f.label}
                    {f.count !== null && <span className="opacity-70">{f.count}</span>}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
          )}
          {!page ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          ) : (
            <>
              {page.pinned.length > 0 && (
                <section className="flex flex-col gap-1.5">
                  <h3 className="arcade-label text-xs text-star">
                    <Trans>With you</Trans>
                  </h3>
                  <ul className="flex flex-col gap-1.5">
                    {page.pinned.map((p) => (
                      <PersonLine key={p.user.id} row={p} action={action(p)} />
                    ))}
                  </ul>
                </section>
              )}
              {page.rows.length > 0 ? (
                <ul className={cn('flex flex-col gap-1.5', page.pinned.length > 0 && 'border-t-2 border-ink/60 pt-2')}>
                  {page.rows.map((p) => (
                    <PersonLine key={p.user.id} row={p} action={action(p)} />
                  ))}
                </ul>
              ) : (
                // The pins above already answer the search or the filter.
                page.pinned.length === 0 && (
                  <p className="text-sm font-semibold text-muted-foreground">
                    {query ? (
                      <Trans>Nobody by that name.</Trans>
                    ) : filter === 'free' ? (
                      <Trans>Everyone is busy right now.</Trans>
                    ) : (
                      <Trans>Nobody playing right now.</Trans>
                    )}
                  </p>
                )
              )}
              {rest > 0 &&
                (page.rows.length < MOST ? (
                  <Button variant="quiet" size="sm" className="self-center" onClick={() => setLimit((l) => Math.min(MOST, l + PAGE))}>
                    <Trans>Show more ({rest})</Trans>
                  </Button>
                ) : (
                  <p className="text-center text-xs font-bold text-muted-foreground">
                    <Trans>And {rest} more. Search to find someone.</Trans>
                  </p>
                ))}
            </>
          )}
        </>
      )}
    </>
  );
  return plain ? (
    <div className={cn('flex flex-col gap-3', className)}>{body}</div>
  ) : (
    <Panel className={cn('flex flex-col gap-3 p-4', className)}>{body}</Panel>
  );
}

/** One person: avatar, name, what they're up to (and why they're pinned), and the row's button. */
function PersonLine({ row, action }: { row: PersonRow; action: ReactNode }) {
  const { t } = useLingui();
  const { user, status, note } = row;
  const mode = status.kind === 'free' ? '' : t(modeInfo(status.mode).label);
  const doing = status.kind === 'free' ? t`Free` : status.kind === 'playing' ? t`In ${mode}` : t`At a ${mode} table`;
  return (
    <li className="flex min-h-10 min-w-0 items-center gap-2.5">
      <UserAvatar user={user} size="sm" connection="online" />
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className="truncate text-sm font-bold">{user.name}</span>
        <span className="line-clamp-2 text-xs font-bold text-muted-foreground">
          {note && <span className="text-star">{t(NOTES[note])} · </span>}
          {doing}
        </span>
      </span>
      {action}
    </li>
  );
}
