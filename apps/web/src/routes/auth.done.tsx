import { i18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { toast } from 'sonner';
import { Splash } from '@/app/shell/Splash';
import { useSession } from '@/stores/session';

/**
 * Website OAuth landing: /auth/done#returnTo=/path. The session itself waits on the server for this
 * browser (HttpOnly cookie); the URL never carries a token.
 */
export const Route = createFileRoute('/auth/done')({
  beforeLoad: async () => {
    const returnTo = new URLSearchParams(location.hash.slice(1)).get('returnTo');
    if (!(await useSession.getState().completeWebSignIn())) toast.error(i18n._(msg`Sign-in expired. Please try again.`));
    // Only same-app paths: '//host' and '/\host' would leave the site.
    throw redirect({ href: returnTo && /^\/(?![/\\])/.test(returnTo) ? returnTo : '/', replace: true });
  },
  pendingComponent: () => <Splash label={msg`Signing you in…`} />,
  staticData: { public: true },
});
