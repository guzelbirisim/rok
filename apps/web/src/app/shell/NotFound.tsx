import { msg } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { Target } from 'lucide-react';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/kit/EmptyState';
import { HOME_PATH } from './access';

export function NotFound() {
  return (
    <EmptyState
      illustration="ghost"
      title={msg`Nothing here`}
      description={msg`This page wandered off the board.`}
      className="min-h-[60dvh] justify-center"
      action={
        <Button asChild>
          <Link to={HOME_PATH}>
            <Target /> <Trans>Go to today's quest</Trans>
          </Link>
        </Button>
      }
    />
  );
}
