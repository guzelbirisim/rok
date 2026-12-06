import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { LogIn } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { CommunityLinks } from './CommunityLinks';
import { RokLogo } from './RokLogo';

const DEFAULT_TITLE = msg`Play chess with your friends`;

/** Big friendly invitation to sign in with Discord (website only; the Activity signs in by itself). */
export function SignInCard({ title = DEFAULT_TITLE, className }: { title?: MessageDescriptor; className?: string }) {
  const signIn = useSession((s) => s.signIn);
  const { i18n } = useLingui();
  return (
    <section
      className={cn('arcade-panel flex flex-col items-center gap-5 p-6 text-center sm:flex-row sm:gap-7 sm:p-8 sm:text-left', className)}
    >
      <RokLogo className="h-28 w-25 shrink-0 sm:h-32 sm:w-29" />
      <div className="flex flex-1 flex-col items-center gap-3 sm:items-start">
        <h1 className="arcade-title text-3xl sm:text-4xl">{i18n._(title)}</h1>
        <p className="text-muted-foreground">
          <Trans>Sign in with Discord to play, chat and climb the leaderboard.</Trans>
        </p>
        <Button size="lg" variant="discord" onClick={() => signIn()} className="mt-1">
          <LogIn /> <Trans>Sign in with Discord</Trans>
        </Button>
        <CommunityLinks className="mt-1 justify-center sm:justify-start" />
      </div>
    </section>
  );
}
