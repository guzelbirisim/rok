import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react';
import { cn } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage, initials } from '@/ui/avatar';

export type Connection = 'online' | 'away' | 'offline';

export interface UserAvatarProps {
  user: { name: string; avatarUrl: string };
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  /** Small dot in the corner showing whether they're connected. */
  connection?: Connection;
  className?: string;
}

const SIZES = { xs: 'size-6 text-[10px]', sm: 'size-8 text-xs', md: 'size-10 text-sm', lg: 'size-14 text-lg', xl: 'size-20 text-2xl' };
const DOT_SIZES = { xs: 'size-2', sm: 'size-2.5', md: 'size-3', lg: 'size-4', xl: 'size-5' };
const DOT_COLORS: Record<Connection, string> = { online: 'bg-primary', away: 'bg-star', offline: 'bg-surface-3' };
const CONNECTION_LABELS: Record<Connection, MessageDescriptor> = { online: msg`online`, away: msg`away`, offline: msg`offline` };

export function UserAvatar({ user, size = 'md', connection, className }: UserAvatarProps) {
  const { i18n } = useLingui();
  return (
    <span className={cn('relative inline-flex shrink-0', className)}>
      <Avatar className={SIZES[size]}>
        <AvatarImage src={user.avatarUrl} alt="" />
        <AvatarFallback>{initials(user.name)}</AvatarFallback>
      </Avatar>
      {connection && (
        <span
          role="img"
          aria-label={i18n._(CONNECTION_LABELS[connection])}
          className={cn('absolute right-0 bottom-0 rounded-full ring-2 ring-ink', DOT_SIZES[size], DOT_COLORS[connection])}
        />
      )}
    </span>
  );
}
