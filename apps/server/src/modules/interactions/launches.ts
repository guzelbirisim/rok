/** How long a Play now! press waits for the Activity to sign in. */
export const LAUNCH_INTENT_TTL_MS = 120_000;

const PLAY_ID = 'rok:play';

/** In-app paths only: "/x", never "//host" or "/\host". */
const LOCAL_PATH = /^\/(?![/\\])[^\s]{0,90}$/;

/** custom_id of a Play now! button; `path` is where the Activity opens. */
export function playCustomId(path?: string): string {
  return path ? `${PLAY_ID}:${path}` : PLAY_ID;
}

/**
 * Reads a Play now! custom_id: `{ path }` (null for the home screen) or null when it isn't one.
 * Only buttons the bot posted reach us, but the path is still checked to be in-app.
 */
export function parsePlayCustomId(customId: string): { path: string | null } | null {
  if (customId === PLAY_ID) return { path: null };
  if (!customId.startsWith(`${PLAY_ID}:`)) return null;
  const path = customId.slice(PLAY_ID.length + 1);
  return LOCAL_PATH.test(path) ? { path } : null;
}

/**
 * The button under a bot message that opens Rok at `path`: Play now! launching the Activity when
 * the server answers interactions, else a link to the website (Discord accepts only https links),
 * else none.
 */
export function playButton(opts: { interactions: boolean; publicUrl: string; path: string; linkLabel: string }): object | null {
  if (opts.interactions) return { type: 2, style: 1, label: 'Play now!', custom_id: playCustomId(opts.path) };
  if (!opts.publicUrl.startsWith('https://')) return null;
  return { type: 2, style: 5, label: opts.linkLabel, url: `${opts.publicUrl.replace(/\/+$/, '')}${opts.path}` };
}

/**
 * Where to open the Activity for someone who just pressed Play now!. Discord launches the Activity
 * without telling it which button was pressed, so the press is remembered by Discord user for a
 * short while and handed out once, at the Activity's sign-in.
 */
export class LaunchIntents {
  private readonly pending = new Map<string, { path: string; at: number }>();
  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  remember(discordUserId: string, path: string): void {
    const now = this.now();
    for (const [id, intent] of this.pending) if (now - intent.at >= LAUNCH_INTENT_TTL_MS) this.pending.delete(id);
    this.pending.set(discordUserId, { path, at: now });
  }

  /** The pending path for this user, if fresh; it is used up either way. */
  take(discordUserId: string): string | null {
    const intent = this.pending.get(discordUserId);
    if (!intent) return null;
    this.pending.delete(discordUserId);
    return this.now() - intent.at < LAUNCH_INTENT_TTL_MS ? intent.path : null;
  }
}
