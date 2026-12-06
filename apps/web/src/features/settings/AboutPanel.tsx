import { Trans, useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { InfoIcon } from 'lucide-react';
import { BUILD_DATE, BUILD_VERSION, shortVersion } from '@/lib/buildInfo';
import { COMMUNITY_INVITE, REPO_URL, SITE_URL } from '@/lib/links';
import { cn } from '@/lib/utils';
import { DiscordIcon, GitHubIcon } from '@/ui/kit/BrandIcons';
import { ExternalLink } from '@/ui/kit/ExternalLink';
import { Panel } from '@/ui/kit/Panel';
import { CHANGELOG, releasedOn } from './changelog';

/** Settings > About: which build this is, where Rok lives, the legal pages and what changed lately. */
export function AboutPanel() {
  const { i18n } = useLingui();
  const version = shortVersion(BUILD_VERSION);
  const built = BUILD_DATE ? i18n.date(BUILD_DATE, { dateStyle: 'medium' }) : null;
  const link = 'font-semibold text-accent underline-offset-2 hover:underline';
  return (
    <Panel className="flex flex-col gap-3 p-4">
      <h2 className="arcade-label flex items-center gap-1.5 text-sm text-accent">
        <InfoIcon aria-hidden className="size-4" />
        <Trans>About Rok</Trans>
      </h2>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
        <dt className="font-semibold text-muted-foreground">
          <Trans>Version</Trans>
        </dt>
        <dd className="font-mono font-semibold break-all" lang="en">
          {version}
        </dd>
        {built && (
          <>
            <dt className="font-semibold text-muted-foreground">
              <Trans>Built on</Trans>
            </dt>
            <dd className="font-semibold">{built}</dd>
          </>
        )}
      </dl>
      <nav className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <ExternalLink href={SITE_URL} className={link}>
          rok.guzelbirisim.com
        </ExternalLink>
        <Link to="/terms" className={link}>
          <Trans>Terms</Trans>
        </Link>
        <Link to="/privacy" className={link}>
          <Trans>Privacy</Trans>
        </Link>
        {COMMUNITY_INVITE && (
          <ExternalLink href={COMMUNITY_INVITE} className={cn(link, 'inline-flex items-center gap-1')}>
            <DiscordIcon className="size-3.5 shrink-0" />
            <Trans>Community server</Trans>
          </ExternalLink>
        )}
        <ExternalLink href={REPO_URL} className={cn(link, 'inline-flex items-center gap-1')}>
          <GitHubIcon className="size-3.5 shrink-0" />
          <Trans>Source code</Trans>
        </ExternalLink>
      </nav>
      <WhatsNewList />
    </Panel>
  );
}

function WhatsNewList() {
  const { i18n, t } = useLingui();
  return (
    <section className="flex flex-col gap-2 border-ink border-t-3 pt-3">
      <h3 className="arcade-label text-sm">
        <Trans>What's new</Trans>
      </h3>
      {CHANGELOG.map((entry) => (
        <div key={entry.id} className="flex flex-col gap-1">
          <span className="text-xs font-bold text-muted-foreground">
            {i18n.date(releasedOn(entry), { dateStyle: 'medium', timeZone: 'UTC' })}
          </span>
          <ul className="flex flex-col gap-1 pl-5 text-sm leading-snug font-semibold">
            {entry.notes.map((note) => (
              <li key={note.id} className="list-disc">
                {t(note)}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
