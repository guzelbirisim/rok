import { Trans, useLingui } from '@lingui/react/macro';
import type { ChallengeView } from '@rok/shared';
import { CheckIcon, SwordsIcon, XIcon } from 'lucide-react';
import { Button } from '@/ui/button';
import { Illustration } from '@/ui/kit/Illustration';
import { tintStyle } from '@/ui/kit/tints';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { describeSetup, modeInfo } from '../modes/registry';
import { ExpiryRing } from './ExpiryRing';

/**
 * Rich toast: avatar, mode, settings, Accept/Decline. For challenges in the room (`PlayWatcher`) and from anywhere
 * else (`HubWatcher`). Rendered by the Toaster, outside the router, so what the buttons do comes from the caller.
 */
export function ChallengeToast({
  challenge,
  busy,
  onAccept,
  onDecline,
}: {
  challenge: Pick<ChallengeView, 'from' | 'to' | 'setup' | 'createdAt' | 'expiresAt'>;
  busy: boolean;
  onAccept: () => void;
  onDecline: () => void;
}) {
  const { t } = useLingui();
  const ui = modeInfo(challenge.setup.mode);
  const game = `${t(ui.label)} ${t(describeSetup(challenge.setup))}`;
  return (
    <div
      style={tintStyle(ui.tint)}
      className="flex w-[min(92vw,360px)] items-center gap-3 rounded-3xl border bg-[linear-gradient(120deg,color-mix(in_oklab,var(--tint)_35%,var(--popover))_0%,var(--popover)_70%)] p-3 shadow-pop"
    >
      <span className="relative">
        <UserAvatar user={challenge.from} size="lg" />
        <Illustration name={ui.illustration} className="absolute -right-2 -bottom-2 size-7" />
      </span>
      {/* The answers sit under the text: beside it, a 360px pop-up left the game itself cut off. */}
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-display text-lg leading-tight font-semibold">{challenge.from.name}</span>
        <span className="line-clamp-2 text-sm leading-tight font-semibold text-muted-foreground">
          {challenge.to ? t`challenges you · ${game}` : t`wants a game · ${game}`}
        </span>
        <div className="mt-2 flex items-center justify-end gap-1.5">
          <ExpiryRing challenge={challenge} />
          <Button
            size="icon-sm"
            variant="secondary"
            aria-label={challenge.to ? t`Decline` : t`Dismiss`}
            disabled={busy}
            onClick={onDecline}
          >
            <XIcon />
          </Button>
          <Button size="sm" disabled={busy} onClick={onAccept}>
            {challenge.to ? <CheckIcon /> : <SwordsIcon />} <Trans>Play</Trans>
          </Button>
        </div>
      </div>
    </div>
  );
}
