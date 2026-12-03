/** Where an automatic jump started: the page, and the navigation intent counter at that moment. */
export interface JumpOrigin {
  href: string;
  intent: number;
}

/**
 * An automatic jump only lands if nothing happened meanwhile: the user is still on the page it
 * started from, and no other session navigation (a click, another jump) went first.
 */
export function jumpStillWanted(start: JumpOrigin, now: JumpOrigin): boolean {
  return start.href === now.href && start.intent === now.intent;
}
