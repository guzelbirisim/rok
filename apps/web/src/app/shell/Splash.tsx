import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react';
import { RokLogo } from './RokLogo';

const SETTING_UP = msg`Setting up the board…`;

/** Full-screen loading state while the session starts. */
export function Splash({ label = SETTING_UP }: { label?: MessageDescriptor }) {
  const { i18n } = useLingui();
  return (
    <div className="grid min-h-dvh place-items-center p-6">
      <div className="flex flex-col items-center gap-4" role="status">
        <RokLogo className="h-22 w-20 animate-bounce motion-reduce:animate-none" />
        <span className="arcade-title text-4xl text-primary">ROK</span>
        <p className="arcade-label text-sm text-muted-foreground">{i18n._(label)}</p>
      </div>
    </div>
  );
}
