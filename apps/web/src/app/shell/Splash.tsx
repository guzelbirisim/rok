import { RokLogo } from './RokLogo';

/** Full-screen loading state while the session starts. */
export function Splash({ label = 'Setting up the board…' }: { label?: string }) {
  return (
    <div className="grid min-h-dvh place-items-center p-6">
      <div className="flex flex-col items-center gap-4" role="status">
        <RokLogo className="h-22 w-20 animate-bounce motion-reduce:animate-none" />
        <span className="arcade-title text-4xl text-primary">ROK</span>
        <p className="arcade-label text-sm text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}
