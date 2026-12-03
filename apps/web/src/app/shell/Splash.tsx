import { Illustration } from '@/ui/kit/Illustration';

/** Full-screen loading state while the session starts. */
export function Splash({ label = 'Setting up the board…' }: { label?: string }) {
  return (
    <div className="grid min-h-dvh place-items-center p-6">
      <div className="flex flex-col items-center gap-3" role="status">
        <Illustration name="chessPawn" className="size-20 animate-bounce" />
        <p className="font-display text-lg font-semibold text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}
