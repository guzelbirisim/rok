import { Trans, useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { TRPCClientError } from '@trpc/client';
import { RotateCcw } from 'lucide-react';
import { errorMessage } from '@/lib/trpc';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/kit/EmptyState';

/** Error state for a page's main query: "not found" sends you home, anything else offers a retry. */
export function LoadError({ error, notFoundTitle, onRetry }: { error: unknown; notFoundTitle: string; onRetry: () => void }) {
  const { t } = useLingui();
  if (error instanceof TRPCClientError && error.data?.code === 'NOT_FOUND')
    return (
      <EmptyState
        illustration="ghost"
        title={notFoundTitle}
        description={t`It may have been a typo in the link.`}
        action={
          <Button asChild>
            <Link to="/">
              <Trans>Go home</Trans>
            </Link>
          </Button>
        }
      />
    );
  return (
    <EmptyState
      illustration="dizzyFace"
      title={t`Couldn't load this`}
      description={errorMessage(error)}
      action={
        <Button onClick={onRetry}>
          <RotateCcw /> <Trans>Try again</Trans>
        </Button>
      }
    />
  );
}
