import { Trans, useLingui } from '@lingui/react/macro';
import { CpuIcon, GraduationCapIcon, TargetIcon } from 'lucide-react';
import { SoloLink } from './SoloLink';

/** What to play alone, as one row: the quest, a bot, lessons. */
export function SoloTiles() {
  const { t } = useLingui();
  return (
    <section className="flex flex-col gap-3">
      <h2 className="arcade-label text-sm text-accent">
        <Trans>Play solo</Trans>
      </h2>
      <div className="grid grid-cols-3 gap-3">
        <SoloLink
          tileOnPhones
          href="/daily"
          icon={<TargetIcon />}
          tint="green"
          title={t`Today's quest`}
          text={t`A new position every day`}
        />
        <SoloLink
          tileOnPhones
          href="/computer"
          icon={<CpuIcon />}
          tint="blue"
          title={t`Play a bot`}
          text={t`9 levels, from First steps to Grandmaster`}
        />
        <SoloLink
          tileOnPhones
          href="/learn"
          icon={<GraduationCapIcon />}
          tint="sky"
          title={t`Learn`}
          text={t`Short lessons, one idea at a time`}
        />
      </div>
    </section>
  );
}
