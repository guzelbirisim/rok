import type { CommunityMembership } from '@rok/shared';
import type { DiscordApi } from '../../platform/discord';
import { captureError } from '../../platform/errors';
import type { TimeSource } from '../../sessions/time';
import { ROK_GUILD_ID } from '../announcements/service';

/** A member stays one a while; someone who isn't yet is asked again soon, so a fresh join shows up quickly. */
export const MEMBER_TTL_MS = 10 * 60_000;
export const NOT_MEMBER_TTL_MS = 2 * 60_000;
/** Answers kept before the oldest are forgotten (a forgotten one just costs a new lookup). */
const MAX_CACHED = 50_000;
/** Discord user ids are snowflakes; other ids (dev-* users) can't be in a Discord server, and Discord refuses them (400). */
const SNOWFLAKE = /^\d{15,21}$/;

export interface CommunityMembershipDeps {
  discord: DiscordApi;
  time: Pick<TimeSource, 'now'>;
}

/**
 * Whether a player is in the official Rok Discord server, so the website stops offering its invite to members.
 * Asked with the bot token and kept only in memory, never stored. A failed lookup answers `unknown` and is not kept.
 */
export class CommunityMembershipService {
  private readonly discord: DiscordApi;
  private readonly time: Pick<TimeSource, 'now'>;
  /** userId → answer and when it expires; Map order is oldest first. */
  private readonly cache = new Map<string, { answer: 'member' | 'not_member'; until: number }>();
  /** Lookups in flight, so a page asking twice at once makes one Discord call. */
  private readonly pending = new Map<string, Promise<CommunityMembership>>();

  constructor(deps: CommunityMembershipDeps) {
    this.discord = deps.discord;
    this.time = deps.time;
  }

  async membership(userId: string): Promise<CommunityMembership> {
    if (!SNOWFLAKE.test(userId)) return 'not_member';
    const cached = this.cache.get(userId);
    if (cached && cached.until > this.time.now()) return cached.answer;
    const running = this.pending.get(userId);
    if (running) return running;
    const lookup = this.lookup(userId).finally(() => this.pending.delete(userId));
    this.pending.set(userId, lookup);
    return lookup;
  }

  private async lookup(userId: string): Promise<CommunityMembership> {
    let member: boolean;
    try {
      member = await this.discord.isGuildMember(ROK_GUILD_ID, userId);
    } catch (err) {
      captureError(err, { procedure: 'community.membership' });
      return 'unknown';
    }
    const answer = member ? 'member' : 'not_member';
    this.cache.delete(userId);
    this.cache.set(userId, { answer, until: this.time.now() + (member ? MEMBER_TTL_MS : NOT_MEMBER_TTL_MS) });
    for (const key of this.cache.keys()) {
      if (this.cache.size <= MAX_CACHED) break;
      this.cache.delete(key);
    }
    return answer;
  }
}
