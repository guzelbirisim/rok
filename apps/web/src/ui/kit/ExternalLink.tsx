import type { ComponentProps, MouseEvent } from 'react';
import { isDiscord } from '@/lib/discord';
import { openExternal } from '@/lib/external';

/** An `<a>` to another website that also works inside Discord's iframe. */
export function ExternalLink({ href, onClick, ...props }: ComponentProps<'a'> & { href: string }) {
  function handleClick(e: MouseEvent<HTMLAnchorElement>) {
    onClick?.(e);
    if (e.defaultPrevented || !isDiscord) return;
    e.preventDefault();
    openExternal(href);
  }
  return <a href={href} target="_blank" rel="noopener noreferrer" onClick={handleClick} {...props} />;
}
