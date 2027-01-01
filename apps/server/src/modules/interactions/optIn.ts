import type { Locale } from '@rok/shared';
import { UserError } from '../../i18n';
import { type BotMessage, type DiscordApi, DiscordApiError } from '../../platform/discord';
import type { TimeSource } from '../../sessions/time';
import { playNowRow } from './launches';

/** Turning messages on again within this long sends no second hello. */
const HELLO_EVERY_MS = 60_000;

export interface OptInMessage {
  content: string;
  locale: Locale;
  /** In-app path the Play now! button opens. */
  path: string;
}

export interface OptInDeps {
  discord: DiscordApi;
  time: Pick<TimeSource, 'now'>;
  /** Origin for a plain link in messages without a button; null when Play now! buttons work. */
  siteUrl: string | null;
}

/**
 * Direct messages to people who asked for them. The bot can only write to people who share a server with it or
 * added Rok to their account, and who allow messages; the hello tells them right away whether it works.
 */
export class OptInMessages {
  private readonly deps: OptInDeps;
  /** When each player last got a hello. */
  private readonly helloAt = new Map<string, number>();

  constructor(deps: OptInDeps) {
    this.deps = deps;
  }

  /** The first message, sent before a choice is saved; throws PRECONDITION_FAILED when Discord won't deliver it. */
  async hello(userId: string, message: OptInMessage): Promise<void> {
    const now = this.deps.time.now();
    for (const [id, at] of this.helloAt) if (now - at >= HELLO_EVERY_MS) this.helloAt.delete(id);
    if (this.helloAt.has(userId)) return;
    // Noted first, so a second tap meanwhile sends nothing.
    this.helloAt.set(userId, now);
    let sent = false;
    try {
      sent = await this.send(userId, message);
    } finally {
      if (!sent) this.helloAt.delete(userId);
    }
    if (!sent) {
      throw new UserError(
        'PRECONDITION_FAILED',
        /*i18n*/ "Discord won't let Rok message you. Allow direct messages, and add Rok to your account or join a server that has it.",
      );
    }
  }

  /** False when Discord says this person can't be messaged. */
  async send(userId: string, { content, locale, path }: OptInMessage): Promise<boolean> {
    const { discord, siteUrl } = this.deps;
    const message: BotMessage = siteUrl
      ? { content: `${content}\n${siteUrl}${path}` }
      : { content, components: [playNowRow(locale, path)] };
    try {
      return (await discord.sendDirectMessage(userId, message)) !== null;
    } catch (err) {
      // 400: no such user (a dev account); 403: messages closed, or nothing in common with the bot.
      if (err instanceof DiscordApiError && (err.status === 400 || err.status === 403)) return false;
      throw err;
    }
  }
}
