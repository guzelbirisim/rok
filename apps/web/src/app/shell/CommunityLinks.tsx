import { Trans } from '@lingui/react/macro';
import { COMMUNITY_INVITE, REPO_URL } from '@/lib/links';
import { cn } from '@/lib/utils';
import { DiscordIcon, GitHubIcon } from '@/ui/kit/BrandIcons';
import { ExternalLink } from '@/ui/kit/ExternalLink';

const LINK = 'inline-flex items-center gap-1.5 font-semibold text-muted-foreground underline-offset-2 hover:text-accent hover:underline';

/** The community Discord server and the source code, for people who aren't signed in too. */
export function CommunityLinks({ className }: { className?: string }) {
  return (
    <nav className={cn('flex flex-wrap items-center gap-x-4 gap-y-1 text-sm', className)}>
      {COMMUNITY_INVITE && (
        <ExternalLink href={COMMUNITY_INVITE} className={LINK}>
          <DiscordIcon className="size-4 shrink-0" />
          <Trans>Join the Rok Discord</Trans>
        </ExternalLink>
      )}
      <ExternalLink href={REPO_URL} className={LINK}>
        <GitHubIcon className="size-4 shrink-0" />
        <Trans>Open source on GitHub</Trans>
      </ExternalLink>
    </nav>
  );
}
