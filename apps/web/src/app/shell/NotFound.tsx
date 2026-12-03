import { Link } from '@tanstack/react-router';
import { Target } from 'lucide-react';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/kit/EmptyState';
import { HOME_PATH } from './access';

export function NotFound() {
  return (
    <EmptyState
      illustration="ghost"
      title="Nothing here"
      description="This page wandered off the board."
      className="min-h-[60dvh] justify-center"
      action={
        <Button asChild>
          <Link to={HOME_PATH}>
            <Target /> Go to today's quest
          </Link>
        </Button>
      }
    />
  );
}
