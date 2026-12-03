import { LogIn } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { RokLogo } from './RokLogo';

/** Big friendly invitation to sign in with Discord (website only; the Activity signs in by itself). */
export function SignInCard({ title = 'Play chess with your friends', className }: { title?: string; className?: string }) {
  const signIn = useSession((s) => s.signIn);
  return (
    <section
      className={cn('arcade-panel flex flex-col items-center gap-5 p-6 text-center sm:flex-row sm:gap-7 sm:p-8 sm:text-left', className)}
    >
      <RokLogo className="h-28 w-25 shrink-0 sm:h-32 sm:w-29" />
      <div className="flex flex-1 flex-col items-center gap-3 sm:items-start">
        <h1 className="arcade-title text-3xl sm:text-4xl">{title}</h1>
        <p className="text-muted-foreground">Sign in with Discord to play, chat and climb the leaderboard.</p>
        <Button size="lg" variant="discord" onClick={() => signIn()} className="mt-1">
          <LogIn /> Sign in with Discord
        </Button>
      </div>
    </section>
  );
}
