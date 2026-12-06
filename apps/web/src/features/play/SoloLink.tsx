import type { ReactNode } from 'react';
import { HrefLink } from '@/ui/kit/HrefLink';
import { TINTS, type Tint } from '@/ui/kit/tints';

/** A big tappable card to something you can play alone: the quest, a bot, lessons. */
export function SoloLink({ href, icon, tint, title, text }: { href: string; icon: ReactNode; tint: Tint; title: string; text: string }) {
  return (
    <HrefLink
      href={href}
      className="arcade-panel press-3d flex items-center gap-4 p-4 outline-none [--press-edge:var(--ink)] focus-visible:ring-4 focus-visible:ring-ring/60"
    >
      <span
        style={{ background: TINTS[tint] }}
        className="grid size-12 shrink-0 place-items-center rounded-[14px] border-3 border-ink text-ink [&_svg]:size-6"
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="arcade-label text-base">{title}</span>
        <span className="truncate text-xs font-bold text-muted-foreground">{text}</span>
      </span>
    </HrefLink>
  );
}
