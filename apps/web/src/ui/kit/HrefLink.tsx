import { Link } from '@tanstack/react-router';
import type { ComponentProps } from 'react';

export interface HrefLinkProps extends Omit<ComponentProps<'a'>, 'href'> {
  /** In-app path, may include a query: '/play?mode=bughouse'. */
  href: string;
}

/**
 * Router link for a path held as a plain string: destinations built from data, or routes owned by
 * features that may not be registered yet. Prefer the typed `<Link to>` for known routes.
 */
export function HrefLink({ href, ...props }: HrefLinkProps) {
  // The router resolves `href` and ignores `to`; `to` only satisfies the typed Link API.
  return <Link to="." href={href} {...props} />;
}
