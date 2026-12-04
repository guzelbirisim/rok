import { RokLogo } from '@/app/shell/RokLogo';

/** Picture-in-picture for the openings lists: one summary line, nothing to tap. */
export function CompactLearnLine({ eyebrow, text }: { eyebrow: string; text: string }) {
  return (
    <div className="flex h-dvh items-center gap-4 overflow-hidden p-4">
      <RokLogo className="h-18 w-16 shrink-0" />
      <div className="flex min-w-0 flex-col gap-2">
        <span className="arcade-label text-sm text-accent">{eyebrow}</span>
        <span className="arcade-title line-clamp-2 text-lg leading-tight">{text}</span>
      </div>
    </div>
  );
}
