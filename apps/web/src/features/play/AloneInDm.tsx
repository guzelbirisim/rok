import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { CpuIcon, GraduationCapIcon, LayoutGridIcon, TargetIcon, UsersIcon } from 'lucide-react';
import { SoloLink } from './SoloLink';

/** The lobby in a Discord DM where you're the only one (`isAloneInDm`): solo play first, then how to play a friend. */
export function AloneInDm({ live }: { live: number }) {
  const { t } = useLingui();
  return (
    // Centered in the space under the bars, like the lobby's other "just you" screen.
    <div className="mx-auto flex min-h-[calc(100dvh-var(--shell-top)-var(--shell-bottom)-1rem)] w-full max-w-2xl flex-col justify-center gap-4 py-2 sm:py-6">
      <h1 className="arcade-title text-3xl leading-none sm:text-4xl">
        <Trans>Just you in here</Trans>
      </h1>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <SoloLink
          href="/computer"
          icon={<CpuIcon />}
          tint="blue"
          title={t`Play the computer`}
          text={t`9 levels, from First steps to Grandmaster`}
        />
        <SoloLink href="/daily" icon={<TargetIcon />} tint="green" title={t`Today's quest`} text={t`A new position every day`} />
        <SoloLink href="/learn" icon={<GraduationCapIcon />} tint="sky" title={t`Learn`} text={t`Short lessons, one idea at a time`} />
        {live > 0 && (
          <SoloLink
            href="/watch"
            icon={<LayoutGridIcon />}
            tint="pink"
            title={t`Watch all`}
            text={t`${plural(live, { one: '# game on now', other: '# games on now' })}`}
          />
        )}
      </div>
      <p className="flex items-start gap-2 text-sm font-semibold text-muted-foreground">
        <UsersIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
        <Trans>To play a friend, start Rok in a DM or a voice channel with them.</Trans>
      </p>
    </div>
  );
}
