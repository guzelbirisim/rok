import { Trans, useLingui } from '@lingui/react/macro';
import { Link, useLocation } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useIsCompact } from '@/stores/layout';
import { Panel } from '@/ui/kit/Panel';

/** When the Terms or the Privacy Policy last changed (UTC). */
const LAST_UPDATED = Date.UTC(2026, 11, 12);
export const CONTACT_EMAIL = 'info@hlltzcnkb.com';

/** Shared frame for the Terms and Privacy pages: title, date, then plain sections in one readable column. */
export function LegalPage({ title, intro, children }: { title: string; intro: ReactNode; children: ReactNode }) {
  const { i18n } = useLingui();
  const compact = useIsCompact();
  const path = useLocation({ select: (l) => l.pathname });
  // Picture-in-picture is too small to read a policy: name the page and where to read it.
  if (compact)
    return (
      <div className="flex h-dvh flex-col justify-center gap-1 overflow-hidden p-4">
        <span className="arcade-title text-2xl">{title}</span>
        <span className="text-sm font-semibold break-all text-muted-foreground">
          <Trans>Read it at rok.guzelbirisim.com{path}</Trans>
        </span>
      </div>
    );
  const updated = i18n.date(new Date(LAST_UPDATED), { dateStyle: 'long', timeZone: 'UTC' });
  return (
    <article className="mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-4 pt-1 pb-6">
      <header className="flex flex-col">
        <span className="arcade-label text-sm text-accent">
          <Trans>Last updated {updated}</Trans>
        </span>
        <h1 className="arcade-title text-3xl break-words sm:text-4xl">{title}</h1>
      </header>
      <Panel className="flex flex-col gap-5 p-4 text-sm leading-relaxed sm:p-6 sm:text-base [&_a]:font-semibold [&_a]:text-accent [&_a]:underline [&_a]:underline-offset-2 [&_li]:ml-5 [&_li]:list-disc [&_ul]:flex [&_ul]:flex-col [&_ul]:gap-1.5">
        {i18n.locale !== 'en' && (
          <p className="rounded-[12px] bg-muted p-3 text-sm font-semibold text-muted-foreground">
            <Trans>This is a translation to help you read it. If it differs from the English version, the English version applies.</Trans>
          </p>
        )}
        <p className="font-semibold">{intro}</p>
        {children}
      </Panel>
      <LegalLinks />
    </article>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 break-words">
      <h2 className="arcade-label text-sm text-accent sm:text-base">{title}</h2>
      {children}
    </section>
  );
}

export function Email() {
  return <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;
}

/** The small "Terms · Privacy" row under the legal pages (Settings links them from About). */
function LegalLinks() {
  const { t } = useLingui();
  const link = 'rounded px-1 font-semibold text-muted-foreground underline-offset-2 hover:text-foreground hover:underline';
  return (
    <nav aria-label={t`Legal`} className="flex items-center justify-center gap-3 text-xs">
      <Link to="/terms" className={link}>
        <Trans>Terms</Trans>
      </Link>
      <span aria-hidden className="text-muted-foreground">
        ·
      </span>
      <Link to="/privacy" className={link}>
        <Trans>Privacy</Trans>
      </Link>
    </nav>
  );
}
