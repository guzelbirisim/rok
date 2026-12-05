import { createPublicKey, type KeyObject, verify } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { metrics } from '../../platform/metrics';
import type { Services } from '../../services';
import { parsePlayCustomId } from './launches';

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

const PING = 1;
const APPLICATION_COMMAND = 2;
const MESSAGE_COMPONENT = 3;
const PRIMARY_ENTRY_POINT = 4;

const RESPONSE = { PONG: 1, MESSAGE: 4, LAUNCH_ACTIVITY: 12 } as const;
const EPHEMERAL = 64;

const interactionSchema = z.object({
  type: z.number().int(),
  data: z.object({ custom_id: z.string().optional(), type: z.number().int().optional() }).optional(),
  member: z.object({ user: z.object({ id: z.string() }) }).optional(),
  user: z.object({ id: z.string() }).optional(),
});

/**
 * Discord interactions (Developer Portal > Interactions Endpoint URL): Play now! buttons on the
 * bot's messages and the app's Launch command open the Activity. Only mounted when
 * DISCORD_PUBLIC_KEY is set, since requests can't be verified without it.
 */
export function registerInteractionRoutes(app: FastifyInstance, { env, launches }: Services): void {
  if (!env.DISCORD_PUBLIC_KEY) return;
  const key = interactionKey(env.DISCORD_PUBLIC_KEY);

  // Its own scope, so only this route keeps the raw body the signature covers.
  void app.register(async (scope) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser('*', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));

    scope.post('/api/discord/interactions', async (req, reply) => {
      const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (!verifyInteraction(key, req.headers['x-signature-ed25519'], req.headers['x-signature-timestamp'], body)) {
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
      metrics.interaction(parsed.data.type);
      const interaction = parsed.data;

      if (interaction.type === PING) return { type: RESPONSE.PONG };
      if (interaction.type === APPLICATION_COMMAND && interaction.data?.type === PRIMARY_ENTRY_POINT) {
        return { type: RESPONSE.LAUNCH_ACTIVITY };
      }
      const play = interaction.type === MESSAGE_COMPONENT ? parsePlayCustomId(interaction.data?.custom_id ?? '') : null;
      if (play) {
        const userId = interaction.member?.user.id ?? interaction.user?.id;
        if (userId && play.path) launches.remember(userId, play.path);
        return { type: RESPONSE.LAUNCH_ACTIVITY };
      }
      return { type: RESPONSE.MESSAGE, data: { content: 'Press Play now! to open Rok.', flags: EPHEMERAL } };
    });
  });
}
