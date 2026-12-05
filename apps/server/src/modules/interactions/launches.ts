import type { Locale } from '@rok/shared';
import { i18nFor } from '../../i18n';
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
 * Only buttons on Rok's own messages reach us, but the path is still checked to be in-app.
 */
export function parsePlayCustomId(customId: string): { path: string | null } | null {
  if (customId === PLAY_ID) return { path: null };
  if (!customId.startsWith(`${PLAY_ID}:`)) return null;
  const path = customId.slice(PLAY_ID.length + 1);
  return LOCAL_PATH.test(path) ? { path } : null;
}

/** The action row with one Play now! button under Rok's messages; pressing it launches the Activity at `path` (else its home). */
export function playNowRow(locale: Locale, path?: string): object {
  const i18n = i18nFor(locale);
  return { type: 1, components: [{ type: 2, style: 1, label: i18n._('Play now!'), custom_id: playCustomId(path) }] };
}

/**
 * Someone opened Rok from Discord: the App Launcher's Launch command or a Play now! button. Its token
 * lets the app send and edit follow-up messages in that chat for 15 minutes, with no bot in the server.
 */
export interface Launch {
  token: string;
  userId: string;
  /** Display name in Discord. */
  name: string;
  /** Null in DMs and group DMs. */
  guildId: string | null;
  channelId: string;
  /** Language for what the launch posts in the channel (`channelLocale` from i18n/discord.ts). */
  channelLocale: Locale;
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
