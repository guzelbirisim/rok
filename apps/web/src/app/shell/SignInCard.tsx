import { LogIn } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { Illustration } from '@/ui/kit/Illustration';

/** Big friendly invitation to sign in with Discord (website only; the Activity signs in by itself). */
export function SignInCard({ title = 'Play chess with your friends', className }: { title?: string; className?: string }) {
  const signIn = useSession((s) => s.signIn);
  return (
    <section
      className={cn(
        'relative isolate flex flex-col items-center gap-4 overflow-hidden rounded-3xl bg-[linear-gradient(150deg,#6d7bff_0%,#5865f2_45%,#3c45a5_100%)] p-6 text-center text-white shadow-pop sm:flex-row sm:p-8 sm:text-left',
        className,
      )}
    >
      <span aria-hidden className="absolute -top-16 -left-10 -z-10 size-48 rounded-full bg-white/15" />
      <span aria-hidden className="absolute -right-10 -bottom-20 -z-10 size-56 rounded-full bg-black/10" />
      <div className="relative flex shrink-0 items-end">
        <Illustration name="chessPawn" float className="size-24 sm:size-28" />
        <Illustration name="crown" className="-ml-6 size-14 -rotate-12" />
      </div>
      <div className="flex flex-1 flex-col items-center gap-3 sm:items-start">
        <h1 className="font-display text-3xl font-semibold leading-tight [text-shadow:0_2px_0_rgb(0_0_0/0.25)] sm:text-4xl">{title}</h1>
        <p className="font-semibold text-white/90">Sign in with Discord to play, chat and climb the leaderboard.</p>
        <Button size="lg" variant="warning" onClick={() => signIn()} className="mt-1">
          <LogIn /> Sign in with Discord
        </Button>
      </div>
    </section>
  );
}
