import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { ChallengeView } from '@rok/shared';
import { SwordsIcon } from 'lucide-react';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { tintStyle } from '@/ui/kit/tints';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { describeSetup, modeInfo } from '../modes/registry';
import { useAcceptChallenge } from './ChallengeCard';
import { ShowMore, useShown } from './ShowMore';

/** Challenges anyone here can take, as compact rows: 5 at first, the rest on request. Hidden while there are none. */
export function OpenChallenges({ challenges, total }: { challenges: ChallengeView[]; total: number }) {
  const { limit, more } = useShown(5);
  if (challenges.length === 0) return null;
  const shown = challenges.slice(0, limit);
  return (
    <Panel className="flex flex-col gap-2.5 p-4">
      <h2 className="arcade-label flex items-center gap-1.5 text-sm text-star">
        <Trans>Open games</Trans>
        <Chip>{total}</Chip>
        <InfoHint title={msg`Open games`} side="left">
          <Trans>Games someone opened for anyone here. Tap Play to take one; the first to tap gets it.</Trans>
        </InfoHint>
      </h2>
      <ul className="flex flex-col gap-1.5">
        {shown.map((c) => (
          <OpenChallengeRow key={c.id} challenge={c} />
        ))}
      </ul>
      <ShowMore shown={shown.length} listed={challenges.length} total={total} onMore={more} />
    </Panel>
  );
}

function OpenChallengeRow({ challenge }: { challenge: ChallengeView }) {
  const { t } = useLingui();
  const accept = useAcceptChallenge();
  const ui = modeInfo(challenge.setup.mode);
  const name = challenge.from.name;
  return (
    <li style={tintStyle(ui.tint)} className="flex min-h-10 min-w-0 items-center gap-2.5">
      <UserAvatar user={challenge.from} size="sm" connection="online" />
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className="truncate text-sm font-bold">{name}</span>
        <span className="line-clamp-2 text-xs font-bold text-muted-foreground">
          {t(ui.label)} · <span className="text-(--tint)">{t(describeSetup(challenge.setup))}</span>
        </span>
      </span>
      <Button size="sm" aria-label={t`Play ${name}`} disabled={accept.isPending} onClick={() => accept.mutate({ id: challenge.id })}>
        <SwordsIcon /> <Trans>Play</Trans>
      </Button>
    </li>
  );
}
