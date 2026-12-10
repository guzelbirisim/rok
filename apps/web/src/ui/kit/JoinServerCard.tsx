import { Trans, useLingui } from '@lingui/react/macro';
import { XIcon } from 'lucide-react';
import { useId } from 'react';
import { CHARACTERS } from '@/assets/characters';
import { COMMUNITY_INVITE } from '@/lib/links';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { DiscordIcon } from './BrandIcons';
import { ExternalLink } from './ExternalLink';
import { Panel } from './Panel';

const Rok = CHARACTERS.rokNice;

export interface JoinServerCardProps {
  /** `card`: its own panel. `row`: one compact line, for inside another panel or a list. */
  form: 'card' | 'row';
  /** Join was tapped; the invite opens by itself (Discord asks first inside the Activity). */
  onJoin?: () => void;
  onDismiss: () => void;
  className?: string;
}

/**
 * "Join the Rok server": the community Discord server's invite with Rok, a short pitch, Join and a close button.
 * Join opens the invite through Discord's own join flow; nothing joins anyone by itself. Renders nothing when the
 * build has no invite (`VITE_COMMUNITY_INVITE`). When it shows is the caller's business (`features/community`).
 */
export function JoinServerCard({ form, onJoin, onDismiss, className }: JoinServerCardProps) {
  const { t } = useLingui();
  const titleId = useId();
  if (!COMMUNITY_INVITE) return null;
  const card = form === 'card';
  // In a very narrow row (a game's side column) Join keeps just the Discord mark, so the title has room.
  const join = (
    <Button asChild variant="discord" size="sm" className={cn('shrink-0', !card && '@max-3xs:px-2.5')}>
      <ExternalLink href={COMMUNITY_INVITE} onClick={onJoin}>
        <DiscordIcon />
        <span className={cn(!card && 'sr-only @3xs:not-sr-only')}>
          <Trans context="join a Discord server">Join</Trans>
        </span>
      </ExternalLink>
    </Button>
  );
  const close = (
    <Button variant="ghost" size="icon-sm" aria-label={t`Not now`} onClick={onDismiss} className="shrink-0">
      <XIcon />
    </Button>
  );
  const title = (
    <span id={titleId} className={cn('font-extrabold leading-tight', card ? 'text-base' : 'text-xs @xs:text-sm')}>
      <Trans>Join the Rok server</Trans>
    </span>
  );
  const pitch = (place: string) => (
    <span className={cn('leading-snug font-semibold text-muted-foreground', place)}>
      <Trans>News, tournaments and Rok stickers for your chats</Trans>
    </span>
  );
  // Still until hovered: a looping hop would pull the eye from the result.
  const rok = (place: string) => (
    <span className={cn('rok-char-idle shrink-0', place)}>
      <Rok />
    </span>
  );

  if (card)
    return (
      <Panel role="region" aria-labelledby={titleId} className={cn('flex w-full items-start gap-3 p-3 text-left', className)}>
        {rok('size-14')}
        <div className="flex min-w-0 flex-1 flex-col">
          {title}
          {pitch('text-sm')}
          <div className="mt-2 flex">{join}</div>
        </div>
        {close}
      </Panel>
    );
  // One line, so a result panel keeps its board big. Rok and the pitch join in only where there is room.
  return (
    <section aria-labelledby={titleId} className={cn('@container w-full rounded-2xl bg-muted py-1.5 pr-1.5 pl-2.5 text-left', className)}>
      <div className="flex items-center gap-2">
        {rok('hidden size-10 @xs:block')}
        <div className="flex min-w-0 flex-1 flex-col">
          {title}
          {pitch('hidden text-xs @xs:line-clamp-2')}
        </div>
        {join}
        {close}
      </div>
    </section>
  );
}
