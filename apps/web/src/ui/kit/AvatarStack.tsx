import type { PublicUser } from '@rok/shared';
import { cn } from '@/lib/utils';
import { UserAvatar } from './UserAvatar';

export interface AvatarStackProps {
  users: readonly PublicUser[];
  /** Avatars shown before the "+N" bubble. */
  max?: number;
  /** Everyone, when `users` lists only some of them: the "+N" counts the rest. */
  total?: number;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

const OVERLAP = { xs: '-ml-1.5', sm: '-ml-2', md: '-ml-3' };
const MORE = { xs: 'size-6 text-[10px]', sm: 'size-8 text-xs', md: 'size-10 text-sm' };

/** Overlapping avatars of who's here, with names on hover (native titles: the shell shows this, so no tooltip library). */
export function AvatarStack({ users, max = 5, total = users.length, size = 'sm', className }: AvatarStackProps) {
  const shown = users.slice(0, max);
  const hidden = total - shown.length;
  return (
    <div className={cn('flex items-center', className)}>
      {shown.map((u, i) => (
        <span key={u.id} title={u.name} className={cn('transition-transform hover:z-10 hover:-translate-y-0.5', i > 0 && OVERLAP[size])}>
          <UserAvatar user={u} size={size} />
        </span>
      ))}
      {hidden > 0 && (
        <span
          className={cn(
            'grid place-items-center rounded-[12px] border-3 border-ink bg-surface-3 font-extrabold',
            OVERLAP[size],
            MORE[size],
          )}
        >
          +{hidden}
        </span>
      )}
    </div>
  );
}
