import { type ErrorComponentProps, Link, useRouter } from '@tanstack/react-router';
import { House, RotateCcw } from 'lucide-react';
import { errorMessage } from '@/lib/trpc';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/kit/EmptyState';

/** Friendly screen for errors thrown while loading or rendering a route. */
export function RouteError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <EmptyState
      illustration="dizzyFace"
      title="Oops, something broke"
      description={errorMessage(error)}
      className="min-h-[60dvh] justify-center"
      action={
        <div className="flex flex-wrap justify-center gap-3">
          <Button
            onClick={() => {
              reset();
              void router.invalidate();
            }}
          >
            <RotateCcw /> Try again
          </Button>
          <Button variant="secondary" asChild>
            <Link to="/">
              <House /> Home
            </Link>
          </Button>
        </div>
      }
    />
  );
}
