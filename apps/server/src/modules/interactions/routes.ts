import { createPublicKey, type KeyObject, verify } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { i18nFor } from '../../i18n';
import { channelLocale, userLocale } from '../../i18n/discord';
import { metrics } from '../../platform/metrics';
import type { Services } from '../../services';
import type { Sighting } from '../communities/service';
import { type Launch, parsePlayCustomId } from './launches';

/** DER header of an Ed25519 SubjectPublicKeyInfo; the raw 32-byte key follows it. */
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');
const SIGNATURE = /^[0-9a-f]{128}$/i;

/** Discord's app public key (64 hex characters) as a key node:crypto can verify with. */
export function interactionKey(publicKeyHex: string): KeyObject {
  return createPublicKey({ key: Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(publicKeyHex, 'hex')]), format: 'der', type: 'spki' });
}

/** Discord signs `timestamp + body` with the app's key; anything else must be refused. */
export function verifyInteraction(key: KeyObject, signature: unknown, timestamp: unknown, body: Buffer): boolean {
  if (typeof signature !== 'string' || !SIGNATURE.test(signature) || typeof timestamp !== 'string' || !timestamp) return false;
  return verify(null, Buffer.concat([Buffer.from(timestamp), body]), key, Buffer.from(signature, 'hex'));
}

/** A signed request older or newer than this is refused: a captured one can't be replayed later. */
export const INTERACTION_MAX_SKEW_MS = 5 * 60_000;
/** Interaction tokens live 15 minutes, so a replay inside that window is caught by id. */
export const INTERACTION_DEDUPE_MS = 15 * 60_000;

/** Discord's `X-Signature-Timestamp` (unix seconds) is within the allowed skew of `now`. */
export function freshTimestamp(timestamp: unknown, now: number): boolean {
  if (typeof timestamp !== 'string' || !/^\d{1,12}$/.test(timestamp)) return false;
  return Math.abs(Number(timestamp) * 1000 - now) <= INTERACTION_MAX_SKEW_MS;
}

/** Interaction ids answered in the last 15 minutes, in memory (one pod). */
export class SeenInteractions {
  private readonly seen = new Map<string, number>();
  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  /** True the first time an id is seen; false for a replay. */
  first(id: string): boolean {
    const now = this.now();
    // Insertion order is time order, so the expired ones are at the front.
    for (const [seenId, expiresAt] of this.seen) {
      if (expiresAt > now) break;
      this.seen.delete(seenId);
    }
    if (this.seen.has(id)) return false;
    this.seen.set(id, now + INTERACTION_DEDUPE_MS);
    return true;
  }
}

const PING = 1;
const APPLICATION_COMMAND = 2;
const MESSAGE_COMPONENT = 3;
const PRIMARY_ENTRY_POINT = 4;

const RESPONSE = { PONG: 1, MESSAGE: 4, LAUNCH_ACTIVITY: 12 } as const;
const EPHEMERAL = 64;

const discordUser = z.object({ id: z.string(), username: z.string().optional(), global_name: z.string().nullish() });

const interactionSchema = z.object({
  id: z.string().min(1).max(32),
  type: z.number().int(),
  token: z.string().optional(),
  guild_id: z.string().optional(),
  // The partial server Discord adds (id, locale, features), also where Rok is only user-installed.
  guild: z.object({ id: z.string(), locale: z.string().optional() }).optional(),
  channel_id: z.string().optional(),
  // Group DMs carry their name and recipients; only the count of recipients is ever read.
  channel: z
    .object({
      id: z.string(),
      type: z.number().int().optional(),
      name: z.string().nullish(),
      recipients: z.array(z.unknown()).optional(),
    })
    .optional(),
  /** Where it was used: 0 a server, 1 a DM with the app, 2 a DM or group DM between people. */
  context: z.number().int().optional(),
  data: z.object({ custom_id: z.string().optional(), type: z.number().int().optional() }).optional(),
  member: z.object({ user: discordUser }).optional(),
  user: discordUser.optional(),
  // The user's Discord language and the server's preferred one (see i18n/discord.ts).
  locale: z.string().optional(),
  guild_locale: z.string().optional(),
});
type Interaction = z.infer<typeof interactionSchema>;

const CHANNEL_DM = 1;
const CHANNEL_GROUP_DM = 3;
const CONTEXT_BOT_DM = 1;

/** Where an interaction happened, for `discord_communities`: the server, else the DM or group DM channel. */
function sightingOf(interaction: Interaction): Sighting | null {
  if (interaction.guild_id) {
    return { id: interaction.guild_id, kind: 'guild', locale: interaction.guild?.locale ?? interaction.guild_locale ?? null };
  }
  const channel = interaction.channel;
  const channelId = interaction.channel_id ?? channel?.id;
  if (!channelId) return null;
  if (channel?.type === CHANNEL_GROUP_DM) {
    return { id: channelId, kind: 'group_dm', name: channel.name ?? null, memberCount: channel.recipients?.length ?? null };
  }
  if (channel?.type === CHANNEL_DM || interaction.context === CONTEXT_BOT_DM) return { id: channelId, kind: 'dm' };
  return { id: channelId, kind: 'private' };
}

/** What a launch's follow-up messages need; null when Discord left something out. */
function launchOf(interaction: Interaction): Launch | null {
  const user = interaction.member?.user ?? interaction.user;
  const channelId = interaction.channel_id ?? interaction.channel?.id;
  if (!interaction.token || !user || !channelId) return null;
  return {
    token: interaction.token,
    userId: user.id,
    name: user.global_name ?? user.username ?? 'Someone',
    guildId: interaction.guild_id ?? null,
    channelId,
    channelLocale: channelLocale(interaction),
  };
}

/**
 * Discord interactions (Developer Portal > Interactions Endpoint URL): the app's Launch command (its
 * handler set to APP_HANDLER, see scripts/discord-entry-point.ts) and Play now! buttons on Rok's
 * messages open the Activity. Each launch then gets its follow-ups: the card telling what the
 * community plays, and yesterday's summary (`DailyCards`).
 * Only mounted when DISCORD_PUBLIC_KEY is set, since requests can't be verified without it.
 */
export function registerInteractionRoutes(app: FastifyInstance, { env, launches, daily, communities }: Services): void {
  if (!env.DISCORD_PUBLIC_KEY) return;
  const key = interactionKey(env.DISCORD_PUBLIC_KEY);
  /** Launches answered in this request; follow-ups wait until Discord has the answer. */
  const answered = new WeakMap<FastifyRequest, Launch>();
  const seen = new SeenInteractions();

  // Its own scope, so only this route keeps the raw body the signature covers.
  void app.register(async (scope) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser('*', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));
    // A follow-up is refused until the interaction has its first answer, so it starts once that is sent.
    scope.addHook('onResponse', async (req, reply) => {
      const launch = answered.get(req);
      if (launch && reply.statusCode === 200) daily.cards.launched(launch);
    });

    scope.post('/api/discord/interactions', async (req, reply) => {
      const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const timestamp = req.headers['x-signature-timestamp'];
      if (!verifyInteraction(key, req.headers['x-signature-ed25519'], timestamp, body) || !freshTimestamp(timestamp, Date.now())) {
        metrics.interaction('invalid');
        return reply.status(401).send({ error: 'invalid_signature' });
      }
      let json: unknown;
      try {
        json = JSON.parse(body.toString('utf8'));
      } catch {
        return reply.status(400).send({ error: 'bad_request' });
      }
      const parsed = interactionSchema.safeParse(json);
      if (!parsed.success) return reply.status(400).send({ error: 'bad_request' });
      if (!seen.first(parsed.data.id)) {
        metrics.interaction('invalid');
        return reply.status(401).send({ error: 'replayed' });
      }
      metrics.interaction(parsed.data.type);
      const interaction = parsed.data;

      if (interaction.type === PING) return { type: RESPONSE.PONG };
      const sighting = sightingOf(interaction);
      if (sighting) communities.seen(sighting);
      const launch = () => {
        const details = launchOf(interaction);
        if (details) answered.set(req, details);
        return { type: RESPONSE.LAUNCH_ACTIVITY };
      };
      if (interaction.type === APPLICATION_COMMAND && interaction.data?.type === PRIMARY_ENTRY_POINT) return launch();
      const play = interaction.type === MESSAGE_COMPONENT ? parsePlayCustomId(interaction.data?.custom_id ?? '') : null;
      if (play) {
        const userId = interaction.member?.user.id ?? interaction.user?.id;
        if (userId && play.path) launches.remember(userId, play.path);
        return launch();
      }
      const i18n = i18nFor(userLocale(interaction));
      return { type: RESPONSE.MESSAGE, data: { content: i18n._('Press Play now! to open Rok.'), flags: EPHEMERAL } };
    });
  });
}
