import { Link } from '@tanstack/react-router';
import { House } from 'lucide-react';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/kit/EmptyState';

export function NotFound() {
  return (
    <EmptyState
      illustration="ghost"
      title="Nothing here"
      description="This page wandered off the board."
      className="min-h-[60dvh] justify-center"
      action={
        <Button asChild>
          <Link to="/">
            <House /> Back home
          </Link>
        </Button>
      }
    />
  );
}
