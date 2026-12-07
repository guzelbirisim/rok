/**
 * Sets up the official Rok Discord server from spec.json (next to this file): roles, categories,
 * channels, Community settings, bot posts, AutoMod, Onboarding, the welcome screen, the icon, and
 * the server's emojis and stickers. Matches things by name, creates what's missing, updates what
 * differs, and deletes only what the spec's "remove" list names. Safe to run again.
 *
 *   npx tsx --env-file=.env apps/server/scripts/community/setup.ts --dry-run   # print the diff only
 *   npx tsx --env-file=.env apps/server/scripts/community/setup.ts             # apply it
 *   npx tsx apps/server/scripts/community/setup.ts --validate   # check spec.json and the emoji and sticker files, offline
 *   ... --force-icon   also replace a server icon that's already set
 *
 * Reads DISCORD_BOT_TOKEN; the bot needs Administrator in the server. The bot never DMs anyone and
 * its posts ping nobody.
 */
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { Resvg } from '@resvg/resvg-js';
import { z } from 'zod';

const API = 'https://discord.com/api/v10';
const here = new URL('.', import.meta.url);
/** Emoji and sticker files in spec.json are relative to the repository root. */
const repoRoot = new URL('../../../../', here);

const PERMS = {
  VIEW_CHANNEL: 1n << 10n,
  SEND_MESSAGES: 1n << 11n,
  MANAGE_MESSAGES: 1n << 13n,
  MENTION_EVERYONE: 1n << 17n,
  MANAGE_THREADS: 1n << 34n,
  CREATE_PUBLIC_THREADS: 1n << 35n,
  CREATE_PRIVATE_THREADS: 1n << 36n,
  SEND_MESSAGES_IN_THREADS: 1n << 38n,
  MODERATE_MEMBERS: 1n << 40n,
};
const SYSTEM_CHANNEL_FLAGS = {
  SUPPRESS_JOIN_NOTIFICATIONS: 1,
  SUPPRESS_PREMIUM_SUBSCRIPTIONS: 2,
  SUPPRESS_GUILD_REMINDER_NOTIFICATIONS: 4,
  SUPPRESS_JOIN_NOTIFICATION_REPLIES: 8,
};
const CHANNEL_TYPES = { text: 0, voice: 2, category: 4, announcement: 5, forum: 15 } as const;
/** Channel types Discord only allows once the server has Community on. */
const NEEDS_COMMUNITY: number[] = [CHANNEL_TYPES.announcement, CHANNEL_TYPES.forum];
const FORUM_REQUIRE_TAG = 1 << 4;
const FORUM_LAYOUT_LIST = 1;
const AUTOMOD_TRIGGERS = { keyword: 1, spam: 3, keyword_preset: 4, mention_spam: 5 } as const;
const AUTOMOD_PRESETS = { PROFANITY: 1, SEXUAL_CONTENT: 2, SLURS: 3 } as const;
const MESSAGE_SEND = 1;
const SUPPRESS_EMBEDS = 1 << 2;

// ---------- spec ----------

const perm = z.enum(Object.keys(PERMS) as [keyof typeof PERMS, ...(keyof typeof PERMS)[]]);
const overwriteSpec = z.object({ role: z.string(), allow: z.array(perm).default([]), deny: z.array(perm).default([]) });
const channelSpec = z.object({
  name: z.string(),
  /** Earlier names of this channel; a match gets renamed to `name`. */
  renamedFrom: z.array(z.string()).default([]),
  type: z.enum(['text', 'voice', 'announcement', 'forum']),
  topic: z.string().optional(),
  overwrites: z.array(overwriteSpec).default([]),
  /** The bot's complete set of posts in this channel, oldest first; extra bot posts get deleted. */
  messages: z.array(z.string()).default([]),
  /** Pin the posts (for chat channels, where they'd otherwise scroll away). */
  pin: z.boolean().default(false),
  requireTag: z.boolean().optional(),
  defaultReaction: z.string().optional(),
  layout: z.literal('list').optional(),
  tags: z
    .array(
      z.object({
        name: z.string(),
        renamedFrom: z.array(z.string()).default([]),
        emoji: z.string(),
        moderated: z.boolean().default(false),
      }),
    )
    .optional(),
});
const specSchema = z.object({
  guildId: z.string(),
  guild: z.object({
    description: z.string(),
    community: z.literal(true),
    verificationLevel: z.number(),
    explicitContentFilter: z.number(),
    defaultMessageNotifications: z.number(),
    preferredLocale: z.string(),
    rulesChannel: z.string(),
    publicUpdatesChannel: z.string(),
    systemChannel: z.string(),
    systemChannelFlags: z.array(z.enum(Object.keys(SYSTEM_CHANNEL_FLAGS) as [keyof typeof SYSTEM_CHANNEL_FLAGS])),
    safetyAlertsChannel: z.string(),
    icon: z.string(),
  }),
  everyone: z.object({ removePermissions: z.array(perm) }),
  roles: z.array(
    z.union([
      z.object({ name: z.string(), existing: z.literal(true) }),
      z.object({
        name: z.string(),
        color: z.string().nullable(),
        hoist: z.boolean(),
        mentionable: z.boolean(),
        permissions: z.array(perm),
        /** Also give this role to the bot itself (e.g. "Bots", so it's listed under it). */
        giveToBot: z.boolean().default(false),
      }),
    ]),
  ),
  categories: z.array(z.object({ name: z.string(), overwrites: z.array(overwriteSpec), channels: z.array(channelSpec) })),
  remove: z.array(z.object({ id: z.string(), name: z.string(), type: z.enum(['text', 'voice', 'category', 'emoji', 'sticker']) })),
  /** Custom emojis: 128x128, at most 256 KiB; an animated WebP or GIF becomes an animated emoji. */
  emojis: z.array(
    z.object({
      name: z.string().regex(/^\w{2,32}$/),
      file: z.string(),
      /** Former names: an emoji found under one gets renamed. */
      renamedFrom: z.array(z.string()).default([]),
    }),
  ),
  /** Stickers: 320x320 PNG or APNG, at most 500 KiB. `tag` is the related emoji, by its Discord name (like "joy" for 😂). */
  stickers: z.array(
    z.object({
      name: z.string().min(2).max(30),
      file: z.string(),
      description: z.string().min(2).max(100),
      tag: z.string().min(1).max(200),
      renamedFrom: z.array(z.string()).default([]),
    }),
  ),
  automod: z.array(
    z.object({
      name: z.string(),
      trigger: z.enum(['keyword', 'spam', 'keyword_preset', 'mention_spam']),
      presets: z.array(z.enum(['PROFANITY', 'SEXUAL_CONTENT', 'SLURS'])).optional(),
      regex: z.array(z.string()).optional(),
      mentionLimit: z.number().optional(),
      raidProtection: z.boolean().optional(),
      block: z.string(),
      alert: z.string(),
      timeoutSeconds: z.number().optional(),
      exemptRoles: z.array(z.string()).default([]),
    }),
  ),
  onboarding: z.object({
    enabled: z.boolean(),
    defaultChannels: z.array(z.string()),
    prompts: z.array(
      z.object({
        title: z.string(),
        singleSelect: z.boolean(),
        required: z.boolean(),
        inOnboarding: z.boolean(),
        options: z.array(
          z.object({
            title: z.string(),
            description: z.string(),
            emoji: z.string(),
            roles: z.array(z.string()),
            channels: z.array(z.string()),
          }),
        ),
      }),
    ),
  }),
  welcomeScreen: z.object({
    enabled: z.boolean(),
    description: z.string(),
    channels: z.array(z.object({ channel: z.string(), emoji: z.string(), description: z.string() })),
  }),
});
const spec = specSchema.parse(JSON.parse(readFileSync(new URL('spec.json', here), 'utf8')));
const G = spec.guildId;

// ---------- emoji and sticker files ----------

const EMOJI_MAX_BYTES = 256 * 1024;
const STICKER_MAX_BYTES = 500 * 1024;

/** Width, height and whether it moves, read from a PNG/APNG or WebP header. */
function imageInfo(buf: Buffer): { type: 'png' | 'webp'; width: number; height: number; animated: boolean } {
  if (buf.subarray(1, 4).toString('latin1') === 'PNG') {
    // IHDR comes first; an APNG has an acTL chunk before the first IDAT.
    const idat = buf.indexOf('IDAT', 8, 'latin1');
    const actl = buf.indexOf('acTL', 8, 'latin1');
    return { type: 'png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), animated: actl !== -1 && actl < idat };
  }
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') {
    if (buf.subarray(12, 16).toString('latin1') !== 'VP8X') throw new Error('only extended (VP8X) WebP files are supported');
    const width = 1 + buf.readUIntLE(24, 3);
    const height = 1 + buf.readUIntLE(27, 3);
    return { type: 'webp', width, height, animated: ((buf[20] ?? 0) & 0b10) !== 0 };
  }
  throw new Error('not a PNG or WebP file');
}

/** Reads every emoji and sticker file and checks Discord's limits, so a bad file fails before anything is sent. */
function loadExpressions() {
  const problems: string[] = [];
  const load = (file: string, size: number, maxBytes: number) => {
    const buf = readFileSync(new URL(file, repoRoot));
    const info = imageInfo(buf);
    if (info.width !== size || info.height !== size) problems.push(`${file}: ${info.width}x${info.height}, needs ${size}x${size}`);
    if (buf.length > maxBytes) problems.push(`${file}: ${buf.length} bytes, at most ${maxBytes}`);
    return { buf, ...info };
  };
  const emojis = spec.emojis.map((e) => ({ ...e, ...load(e.file, 128, EMOJI_MAX_BYTES) }));
  const stickers = spec.stickers.map((s) => ({ ...s, ...load(s.file, 320, STICKER_MAX_BYTES) }));
  for (const s of stickers) if (s.type !== 'png') problems.push(`${s.file}: stickers must be PNG or APNG`);
  for (const list of [spec.emojis, spec.stickers]) {
    const names = list.map((x) => x.name);
    for (const name of new Set(names.filter((n, i) => names.indexOf(n) !== i))) problems.push(`"${name}" is listed twice`);
  }
  if (problems.length) throw new Error(`Emoji and sticker files:\n  ${problems.join('\n  ')}`);
  return { emojis, stickers };
}
const expressions = loadExpressions();

if (process.argv.includes('--validate')) {
  const animated = expressions.emojis.filter((e) => e.animated).length;
  console.log(
    `spec.json is valid: ${expressions.emojis.length} emojis (${animated} animated), ${expressions.stickers.length} stickers, all files within Discord's limits.`,
  );
  process.exit(0);
}

const env = z.object({ DISCORD_BOT_TOKEN: z.string().min(1) }).parse(process.env);
const dryRun = process.argv.includes('--dry-run');
const forceIcon = process.argv.includes('--force-icon');

// ---------- Discord API ----------

class ApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** Calls the API; a FormData body goes as multipart (sticker uploads), anything else as JSON. */
async function call(method: string, path: string, body?: unknown): Promise<unknown> {
  const form = body instanceof FormData;
  for (;;) {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: {
        Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`,
        ...(form ? {} : { 'Content-Type': 'application/json' }),
        'X-Audit-Log-Reason': 'Rok community setup',
      },
      body: body === undefined ? undefined : form ? body : JSON.stringify(body),
    });
    if (res.status === 429) {
      const { retry_after } = z.object({ retry_after: z.number() }).parse(await res.json());
      console.log(`  (rate limited, waiting ${retry_after}s)`);
      await sleep(retry_after * 1000 + 100);
      continue;
    }
    if (!res.ok) throw new ApiError(`${method} ${path}: ${res.status} ${(await res.text()).slice(0, 800)}`, res.status);
    return res.status === 204 ? undefined : res.json();
  }
}
const get = <T extends z.ZodType>(path: string, schema: T): Promise<z.infer<T>> => call('GET', path).then((r) => schema.parse(r));

let changes = 0;
/** Logs a change and, unless this is a dry run, makes it. */
async function change<T>(label: string, run: () => Promise<T>): Promise<T | undefined> {
  changes++;
  console.log(`${dryRun ? '[dry-run] ' : ''}${label}`);
  return dryRun ? undefined : run();
}

const overwrite = z.object({ id: z.string(), type: z.number(), allow: z.string(), deny: z.string() });
type Overwrite = z.infer<typeof overwrite>;
const channel = z.object({
  id: z.string(),
  name: z.string(),
  type: z.number(),
  parent_id: z.string().nullish(),
  position: z.number(),
  topic: z.string().nullish(),
  permission_overwrites: z.array(overwrite).default([]),
  flags: z.number().default(0),
  available_tags: z
    .array(z.object({ id: z.string(), name: z.string(), moderated: z.boolean(), emoji_name: z.string().nullish() }))
    .optional(),
  default_reaction_emoji: z.object({ emoji_name: z.string().nullish() }).nullish(),
  default_forum_layout: z.number().optional(),
});
type Channel = z.infer<typeof channel>;
const role = z.object({
  id: z.string(),
  name: z.string(),
  position: z.number(),
  permissions: z.string(),
  color: z.number(),
  hoist: z.boolean(),
  mentionable: z.boolean(),
  managed: z.boolean(),
});
const guildSchema = z.object({
  features: z.array(z.string()),
  verification_level: z.number(),
  explicit_content_filter: z.number(),
  default_message_notifications: z.number(),
  description: z.string().nullable(),
  preferred_locale: z.string(),
  rules_channel_id: z.string().nullable(),
  public_updates_channel_id: z.string().nullable(),
  system_channel_id: z.string().nullable(),
  system_channel_flags: z.number(),
  safety_alerts_channel_id: z.string().nullable(),
  icon: z.string().nullable(),
  roles: z.array(role),
});

// ---------- read the server ----------

const me = await get('/users/@me', z.object({ id: z.string() }));
const guild = await get(`/guilds/${G}`, guildSchema);
const roles = guild.roles;
const channels = await get(`/guilds/${G}/channels`, z.array(channel));
const community = () => guild.features.includes('COMMUNITY');
console.log(`Server ${G}: ${channels.length} channels, ${roles.length} roles, Community ${community() ? 'on' : 'off'}.`);

/** Stand-in id for something a dry run would create. */
const pending = (name: string) => `new:${name}`;

// ---------- roles ----------

const roleIds = new Map<string, string>();
const everyone = roles.find((r) => r.id === G);
if (!everyone) throw new Error('No @everyone role');
roleIds.set('@everyone', everyone.id);

for (const want of spec.roles) {
  const have = roles.find((r) => r.name === want.name && !r.managed);
  if ('existing' in want) {
    if (!have) throw new Error(`Role "${want.name}" should already exist`);
    roleIds.set(want.name, have.id);
    continue;
  }
  const body = {
    name: want.name,
    permissions: want.permissions.reduce((bits, p) => bits | PERMS[p], 0n).toString(),
    color: want.color ? Number.parseInt(want.color.slice(1), 16) : 0,
    hoist: want.hoist,
    mentionable: want.mentionable,
  };
  if (!have) {
    const made = await change(`+ role ${want.name}`, () => call('POST', `/guilds/${G}/roles`, body).then((r) => role.parse(r)));
    if (made) roles.push(made);
    roleIds.set(want.name, made?.id ?? pending(want.name));
    continue;
  }
  roleIds.set(want.name, have.id);
  const diff = (Object.keys(body) as (keyof typeof body)[]).filter((k) => body[k] !== have[k]);
  if (diff.length) await change(`~ role ${want.name}: ${diff.join(', ')}`, () => call('PATCH', `/guilds/${G}/roles/${have.id}`, body));
}

// Order our roles among themselves (top to bottom as listed), reusing the slots they already hold.
{
  const ours = spec.roles.filter((r) => !('existing' in r)).map((r) => roles.find((x) => x.id === roleIds.get(r.name)));
  if (ours.every((r) => r !== undefined)) {
    const slots = ours.map((r) => r.position).sort((a, b) => b - a);
    const moves = ours.flatMap((r, i) => (r.position === slots[i] ? [] : [{ id: r.id, position: slots[i] }]));
    if (moves.length && new Set(slots).size === slots.length)
      await change(`~ role order: ${ours.map((r) => r.name).join(' > ')}`, () => call('PATCH', `/guilds/${G}/roles`, moves));
  }
  const admin = spec.roles.find((r) => 'existing' in r);
  const adminRole = admin && roles.find((r) => r.id === roleIds.get(admin.name));
  const highest = Math.max(...ours.map((r) => r?.position ?? 0));
  if (adminRole && adminRole.position < highest)
    console.log(`! "${adminRole.name}" sits below our roles; drag it up in Server Settings > Roles.`);
}

{
  const strip = spec.everyone.removePermissions.reduce((bits, p) => bits | PERMS[p], 0n);
  const now = BigInt(everyone.permissions);
  if (now & strip)
    await change(`~ @everyone: remove ${spec.everyone.removePermissions.join(', ')}`, () =>
      call('PATCH', `/guilds/${G}/roles/${G}`, { permissions: (now & ~strip).toString() }),
    );
}

{
  const member = await get(`/guilds/${G}/members/${me.id}`, z.object({ roles: z.array(z.string()) }));
  for (const want of spec.roles) {
    if ('existing' in want || !want.giveToBot) continue;
    const id = roleIds.get(want.name);
    if (id && !member.roles.includes(id))
      await change(`+ give the bot the ${want.name} role`, () => call('PUT', `/guilds/${G}/members/${me.id}/roles/${id}`));
  }
}

// ---------- categories and channels ----------

const ROLE_TARGET = 0;
/** Spec overwrites resolved to role ids; roles a dry run hasn't created yet are left out. */
function resolveOverwrites(specs: z.infer<typeof overwriteSpec>[]): Overwrite[] {
  const byId = new Map<string, { allow: bigint; deny: bigint }>();
  for (const o of specs) {
    const id = roleIds.get(o.role);
    if (!id) throw new Error(`Unknown role "${o.role}" in overwrites`);
    const cur = byId.get(id) ?? { allow: 0n, deny: 0n };
    for (const p of o.allow) cur.allow |= PERMS[p];
    for (const p of o.deny) cur.deny |= PERMS[p];
    byId.set(id, cur);
  }
  return [...byId].map(([id, o]) => ({ id, type: ROLE_TARGET, allow: o.allow.toString(), deny: o.deny.toString() }));
}
/** The spec's overwrites plus whatever else the channel already has (never dropped). */
function mergeOverwrites(have: Overwrite[], want: Overwrite[]): Overwrite[] {
  return [...want, ...have.filter((h) => !want.some((w) => w.id === h.id))];
}
function sameOverwrites(a: Overwrite[], b: Overwrite[]): boolean {
  const key = (list: Overwrite[]) =>
    list
      .map((o) => `${o.id}:${o.type}:${o.allow}:${o.deny}`)
      .sort()
      .join('|');
  return key(a) === key(b);
}

const channelIds = new Map<string, string>();
const deferred: { cat: string; parentId: string; want: z.infer<typeof channelSpec>; overwrites: Overwrite[] }[] = [];

function channelBody(want: z.infer<typeof channelSpec>, parentId: string, overwrites: Overwrite[], have?: Channel) {
  const body: Record<string, unknown> = { name: want.name, type: CHANNEL_TYPES[want.type], permission_overwrites: overwrites };
  if (!parentId.startsWith('new:')) body.parent_id = parentId;
  if (want.topic !== undefined) body.topic = want.topic;
  if (want.type === 'forum') {
    body.flags = ((have?.flags ?? 0) & ~FORUM_REQUIRE_TAG) | (want.requireTag ? FORUM_REQUIRE_TAG : 0);
    if (want.defaultReaction) body.default_reaction_emoji = { emoji_id: null, emoji_name: want.defaultReaction };
    if (want.layout === 'list') body.default_forum_layout = FORUM_LAYOUT_LIST;
    const tags = (want.tags ?? []).map((t) => {
      const id = findTag(have, t)?.id;
      return { ...(id ? { id } : {}), name: t.name, emoji_id: null, emoji_name: t.emoji, moderated: t.moderated };
    });
    const kept = (have?.available_tags ?? []).filter((x) => !tags.some((t) => t.id === x.id || t.name === x.name));
    body.available_tags = [...tags, ...kept];
  }
  return body;
}

/** A forum tag by its name, or by a former name from `renamedFrom` (it then gets renamed). */
function findTag(have: Channel | undefined, want: NonNullable<z.infer<typeof channelSpec>['tags']>[number]) {
  return have?.available_tags?.find((x) => x.name === want.name) ?? have?.available_tags?.find((x) => want.renamedFrom.includes(x.name));
}

function channelDiff(have: Channel, body: Record<string, unknown>, want: z.infer<typeof channelSpec>): string[] {
  const diff: string[] = [];
  if (have.name !== want.name) diff.push(`name (was ${have.name})`);
  if (have.type !== body.type) diff.push('type');
  if (want.topic !== undefined && (have.topic ?? '') !== want.topic) diff.push('topic');
  if (!sameOverwrites(have.permission_overwrites, body.permission_overwrites as Overwrite[])) diff.push('permissions');
  if (want.type === 'forum') {
    if (have.flags !== body.flags) diff.push('require tag');
    if (want.defaultReaction && have.default_reaction_emoji?.emoji_name !== want.defaultReaction) diff.push('default reaction');
    if (want.layout === 'list' && have.default_forum_layout !== FORUM_LAYOUT_LIST) diff.push('layout');
    const tagsDiffer = (want.tags ?? []).some((t) => {
      const x = findTag(have, t);
      return !x || x.name !== t.name || x.emoji_name !== t.emoji || x.moderated !== t.moderated;
    });
    if (tagsDiffer) diff.push('tags');
  }
  return diff;
}

/**
 * Finds a spec channel by name inside its category, so look-alikes elsewhere (like the default #general)
 * stay untouched. Falls back to a former name from `renamedFrom`, which then gets renamed. A text channel
 * where an announcement channel belongs gets converted.
 */
function findChannel(want: z.infer<typeof channelSpec>, parentId: string): Channel | undefined {
  const type = CHANNEL_TYPES[want.type];
  const fits = (c: Channel) =>
    c.parent_id === parentId && (c.type === type || (type === CHANNEL_TYPES.announcement && c.type === CHANNEL_TYPES.text));
  return channels.find((c) => fits(c) && c.name === want.name) ?? channels.find((c) => fits(c) && want.renamedFrom.includes(c.name));
}

async function ensureChannel(catName: string, parentId: string, want: z.infer<typeof channelSpec>, overwrites: Overwrite[]) {
  const type = CHANNEL_TYPES[want.type];
  const have = findChannel(want, parentId);
  const body = channelBody(want, parentId, overwrites, have);
  if (!have) {
    const made = await change(`+ ${want.type} ${catName} / ${want.name}`, () =>
      call('POST', `/guilds/${G}/channels`, body).then((r) => channel.parse(r)),
    );
    if (made) channels.push(made);
    channelIds.set(want.name, made?.id ?? pending(want.name));
    return;
  }
  channelIds.set(want.name, have.id);
  const diff = channelDiff(have, body, want);
  if (diff.length) {
    const { type: _type, ...rest } = body;
    const patch = have.type === type ? rest : body;
    const updated = await change(`~ ${want.type} ${catName} / ${want.name}: ${diff.join(', ')}`, () =>
      call('PATCH', `/channels/${have.id}`, patch).then((r) => channel.parse(r)),
    );
    if (updated) channels.splice(channels.indexOf(have), 1, updated);
  }
}

for (const cat of spec.categories) {
  const overwrites = resolveOverwrites(cat.overwrites);
  const have = channels.find((c) => c.type === CHANNEL_TYPES.category && c.name === cat.name);
  let catId: string;
  if (!have) {
    const made = await change(`+ category ${cat.name}`, () =>
      call('POST', `/guilds/${G}/channels`, { name: cat.name, type: CHANNEL_TYPES.category, permission_overwrites: overwrites }).then((r) =>
        channel.parse(r),
      ),
    );
    if (made) channels.push(made);
    catId = made?.id ?? pending(cat.name);
  } else {
    catId = have.id;
    const merged = mergeOverwrites(have.permission_overwrites, overwrites);
    if (!sameOverwrites(have.permission_overwrites, merged))
      await change(`~ category ${cat.name}: permissions`, () => call('PATCH', `/channels/${have.id}`, { permission_overwrites: merged }));
  }
  channelIds.set(`category:${cat.name}`, catId);
  for (const want of cat.channels) {
    const own = resolveOverwrites([...cat.overwrites, ...want.overwrites]);
    const existing = findChannel(want, catId);
    const merged = mergeOverwrites(existing?.permission_overwrites ?? [], own);
    if (NEEDS_COMMUNITY.includes(CHANNEL_TYPES[want.type]) && !community() && !existing)
      deferred.push({ cat: cat.name, parentId: catId, want, overwrites: merged });
    else await ensureChannel(cat.name, catId, want, merged);
  }
}

/** Resolves a channel name from the spec to its id (or a stand-in on a dry run). */
function channelId(name: string): string {
  const id = channelIds.get(name) ?? (deferred.some((d) => d.want.name === name) ? pending(name) : undefined);
  if (!id) throw new Error(`Channel "${name}" isn't in the spec`);
  return id;
}
const real = (id: string) => (id.startsWith('new:') ? null : id);

// ---------- Community and server settings ----------

if (!community()) {
  const body = {
    features: [...guild.features, 'COMMUNITY'],
    verification_level: spec.guild.verificationLevel,
    explicit_content_filter: spec.guild.explicitContentFilter,
    rules_channel_id: real(channelId(spec.guild.rulesChannel)),
    public_updates_channel_id: real(channelId(spec.guild.publicUpdatesChannel)),
  };
  const updated = await change('~ server: turn on Community', () => call('PATCH', `/guilds/${G}`, body).then((r) => guildSchema.parse(r)));
  if (updated) Object.assign(guild, updated);
}
{
  const want = {
    verification_level: spec.guild.verificationLevel,
    explicit_content_filter: spec.guild.explicitContentFilter,
    default_message_notifications: spec.guild.defaultMessageNotifications,
    description: spec.guild.description,
    preferred_locale: spec.guild.preferredLocale,
    rules_channel_id: real(channelId(spec.guild.rulesChannel)),
    public_updates_channel_id: real(channelId(spec.guild.publicUpdatesChannel)),
    system_channel_id: real(channelId(spec.guild.systemChannel)),
    system_channel_flags: spec.guild.systemChannelFlags.reduce((bits, f) => bits | SYSTEM_CHANNEL_FLAGS[f], 0),
    safety_alerts_channel_id: real(channelId(spec.guild.safetyAlertsChannel)),
  };
  const diff = (Object.keys(want) as (keyof typeof want)[]).filter((k) => want[k] !== guild[k]);
  if (diff.length) {
    const body = Object.fromEntries(diff.map((k) => [k, want[k]]));
    const updated = await change(`~ server settings: ${diff.join(', ')}`, () =>
      call('PATCH', `/guilds/${G}`, body).then((r) => guildSchema.parse(r)),
    );
    if (updated) Object.assign(guild, updated);
  }
}

for (const d of deferred) await ensureChannel(d.cat, d.parentId, d.want, d.overwrites);

// Order channels inside our categories as listed (text and voice sort separately in Discord anyway).
{
  const moves: { id: string; position: number }[] = [];
  for (const cat of spec.categories) {
    const catId = channelIds.get(`category:${cat.name}`);
    const ours = cat.channels.map((c) => channels.find((x) => x.id === channelIds.get(c.name)));
    if (!catId || ours.some((c) => !c)) continue;
    ours.forEach((c, i) => {
      if (c && c.position !== i) moves.push({ id: c.id, position: i });
    });
  }
  if (moves.length) await change(`~ channel order (${moves.length} channels)`, () => call('PATCH', `/guilds/${G}/channels`, moves));
}

// ---------- removals ----------

for (const r of spec.remove) {
  if (r.type === 'emoji' || r.type === 'sticker') continue; // removed with the emojis and stickers below
  const have = channels.find((c) => c.id === r.id);
  if (!have) continue;
  if (have.name !== r.name || have.type !== CHANNEL_TYPES[r.type]) {
    console.log(`! Not deleting ${r.id}: it's now "${have.name}" (type ${have.type}), not ${r.type} "${r.name}".`);
    continue;
  }
  await change(`- ${r.type} ${r.name} (${r.id})`, () => call('DELETE', `/channels/${r.id}`));
}

// ---------- bot posts ----------

function render(text: string): string {
  return text
    .replace(/\{#([^}]+)\}/g, (_, name: string) => `<#${channelId(name)}>`)
    .replace(/\{@([^}]+)\}/g, (_, name: string) => {
      const id = roleIds.get(name);
      if (!id) throw new Error(`Unknown role "${name}" in a message`);
      return `<@&${id}>`;
    });
}
const message = z.object({
  id: z.string(),
  content: z.string(),
  author: z.object({ id: z.string() }),
  pinned: z.boolean(),
});
for (const cat of spec.categories) {
  for (const ch of cat.channels) {
    if (!ch.messages.length) continue;
    const id = channelId(ch.name);
    // Pinned posts are found among the pins, so a busy chat can't bury them.
    const posts = id.startsWith('new:')
      ? []
      : ch.pin
        ? (await get(`/channels/${id}/messages/pins?limit=50`, z.object({ items: z.array(z.object({ message })) }))).items.map(
            (p) => p.message,
          )
        : await get(`/channels/${id}/messages?limit=100`, z.array(message));
    const mine = posts.filter((m) => m.author.id === me.id).sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
    for (const [i, raw] of ch.messages.entries()) {
      const content = render(raw);
      const body = { content, flags: SUPPRESS_EMBEDS, allowed_mentions: { parse: [] } };
      const have = mine[i];
      const postId = have
        ? have.id
        : (
            await change(`+ post ${i + 1} in #${ch.name}`, () =>
              call('POST', `/channels/${id}/messages`, body).then((r) => message.parse(r)),
            )
          )?.id;
      if (have && have.content !== content)
        await change(`~ post ${i + 1} in #${ch.name}`, () => call('PATCH', `/channels/${id}/messages/${have.id}`, body));
      if (ch.pin && !have?.pinned)
        await change(`+ pin post ${i + 1} in #${ch.name}`, () => call('PUT', `/channels/${id}/messages/pins/${postId}`));
    }
    for (const extra of mine.slice(ch.messages.length))
      await change(`- extra bot post in #${ch.name} (${extra.content.split('\n')[0]?.slice(0, 40)})`, () =>
        call('DELETE', `/channels/${id}/messages/${extra.id}`),
      );
  }
}

// ---------- AutoMod ----------

const automodRule = z.object({
  id: z.string(),
  name: z.string(),
  creator_id: z.string(),
  trigger_type: z.number(),
  enabled: z.boolean(),
  exempt_roles: z.array(z.string()),
  trigger_metadata: z.record(z.string(), z.unknown()),
  actions: z.array(z.object({ type: z.number(), metadata: z.record(z.string(), z.unknown()).optional() })),
});
const automod = await get(`/guilds/${G}/auto-moderation/rules`, z.array(automodRule));
const SINGLE_RULE_TRIGGERS: number[] = [AUTOMOD_TRIGGERS.spam, AUTOMOD_TRIGGERS.keyword_preset, AUTOMOD_TRIGGERS.mention_spam];
/**
 * Discord's own AutoMod user. Community servers list a built-in "Block Mention Spam" rule made by it;
 * that rule can't be edited over the API (404), but creating our own mention spam rule replaces it.
 */
const DISCORD_AUTOMOD_USER = '1008776202191634432';
const stable = (v: unknown): string =>
  Array.isArray(v)
    ? `[${v.map(stable).join(',')}]`
    : v && typeof v === 'object'
      ? `{${Object.entries(v)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, x]) => `${k}:${stable(x)}`)
          .join(',')}}`
      : JSON.stringify(v);
for (const want of spec.automod) {
  const trigger_type = AUTOMOD_TRIGGERS[want.trigger];
  const trigger_metadata: Record<string, unknown> = {};
  if (want.presets) Object.assign(trigger_metadata, { presets: want.presets.map((p) => AUTOMOD_PRESETS[p]), allow_list: [] });
  if (want.regex) Object.assign(trigger_metadata, { regex_patterns: want.regex, keyword_filter: [], allow_list: [] });
  if (want.mentionLimit !== undefined)
    Object.assign(trigger_metadata, {
      mention_total_limit: want.mentionLimit,
      mention_raid_protection_enabled: want.raidProtection ?? false,
    });
  const actions = [
    { type: 1, metadata: { custom_message: want.block } },
    { type: 2, metadata: { channel_id: real(channelId(want.alert)) } },
    ...(want.timeoutSeconds ? [{ type: 3, metadata: { duration_seconds: want.timeoutSeconds } }] : []),
  ];
  const exempt_roles = want.exemptRoles.map((r) => roleIds.get(r) ?? pending(r)).filter((r) => !r.startsWith('new:'));
  const body = { name: want.name, event_type: MESSAGE_SEND, trigger_type, trigger_metadata, actions, enabled: true, exempt_roles };
  const have = automod.find((r) => r.name === want.name);
  if (!have) {
    const clash =
      SINGLE_RULE_TRIGGERS.includes(trigger_type) &&
      automod.find((r) => r.trigger_type === trigger_type && r.creator_id !== DISCORD_AUTOMOD_USER);
    if (clash) {
      console.log(`! AutoMod "${want.name}" skipped: Discord allows one ${want.trigger} rule and "${clash.name}" already is one.`);
      continue;
    }
    await change(`+ AutoMod ${want.name}`, () => call('POST', `/guilds/${G}/auto-moderation/rules`, body));
    continue;
  }
  const picked = Object.fromEntries(Object.keys(trigger_metadata).map((k) => [k, have.trigger_metadata[k]]));
  const diff = [
    stable(picked) !== stable(trigger_metadata) && 'trigger',
    stable(have.actions.map((a) => ({ type: a.type, metadata: a.metadata ?? {} }))) !== stable(actions) && 'actions',
    !have.enabled && 'enabled',
    stable([...have.exempt_roles].sort()) !== stable([...exempt_roles].sort()) && 'exempt roles',
  ].filter(Boolean);
  if (diff.length) {
    const { trigger_type: _t, ...patch } = body;
    await change(`~ AutoMod ${want.name}: ${diff.join(', ')}`, () => call('PATCH', `/guilds/${G}/auto-moderation/rules/${have.id}`, patch));
  }
}

// ---------- Onboarding ----------

const onboardingOption = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  emoji: z.object({ id: z.string().nullable(), name: z.string().nullable(), animated: z.boolean().optional() }).nullish(),
  role_ids: z.array(z.string()),
  channel_ids: z.array(z.string()),
});
const onboardingPrompt = z.object({
  id: z.string(),
  type: z.number(),
  title: z.string(),
  single_select: z.boolean(),
  required: z.boolean(),
  in_onboarding: z.boolean(),
  options: z.array(onboardingOption),
});
const onboarding = await get(
  `/guilds/${G}/onboarding`,
  z.object({ prompts: z.array(onboardingPrompt), default_channel_ids: z.array(z.string()), enabled: z.boolean(), mode: z.number() }),
);
let nextSnowflake = (BigInt(Date.now()) - 1420070400000n) << 22n;
/** Discord wants client-made snowflake ids for new prompts and options. */
const newId = () => (nextSnowflake++).toString();
{
  const toPut = (p: z.infer<typeof onboardingPrompt>) => ({
    ...p,
    options: p.options.map(({ emoji, ...o }) => ({
      ...o,
      emoji_id: emoji?.id ?? null,
      emoji_name: emoji?.name ?? null,
      emoji_animated: emoji?.animated ?? false,
    })),
  });
  const ours = spec.onboarding.prompts.map((want) => {
    const have = onboarding.prompts.find((p) => p.title === want.title);
    return {
      id: have?.id ?? newId(),
      type: 0,
      title: want.title,
      single_select: want.singleSelect,
      required: want.required,
      in_onboarding: want.inOnboarding,
      options: want.options.map((o) => ({
        id: have?.options.find((x) => x.title === o.title)?.id ?? newId(),
        title: o.title,
        description: o.description,
        emoji_id: null,
        emoji_name: o.emoji,
        emoji_animated: false,
        role_ids: o.roles.map((r) => roleIds.get(r) ?? pending(r)),
        channel_ids: o.channels.map(channelId),
      })),
    };
  });
  const others = onboarding.prompts.filter((p) => !spec.onboarding.prompts.some((w) => w.title === p.title)).map(toPut);
  const defaults = [...new Set([...spec.onboarding.defaultChannels.map(channelId), ...onboarding.default_channel_ids])];
  const body = { prompts: [...ours, ...others], default_channel_ids: defaults, enabled: spec.onboarding.enabled, mode: 0 };
  // Compare without ids, which are new on every run for prompts that don't exist yet.
  const shape = (b: { prompts: unknown[]; default_channel_ids: string[]; enabled: boolean; mode: number }) =>
    stable({
      ...b,
      prompts: JSON.parse(JSON.stringify(b.prompts).replace(/"id":"\d+",?/g, '')),
      default_channel_ids: [...b.default_channel_ids].sort(),
    });
  const current = { ...onboarding, prompts: onboarding.prompts.map(toPut) };
  if (shape(body) !== shape(current))
    await change('~ Onboarding: language prompt, default channels, on', () => call('PUT', `/guilds/${G}/onboarding`, body));
}

// ---------- welcome screen ----------

{
  const empty = { description: null, welcome_channels: [] };
  const have = community()
    ? await get(
        `/guilds/${G}/welcome-screen`,
        z.object({
          description: z.string().nullable(),
          welcome_channels: z.array(z.object({ channel_id: z.string(), description: z.string(), emoji_name: z.string().nullable() })),
        }),
      ).catch((e: unknown) => {
        // 404 until a welcome screen has been set once.
        if (e instanceof ApiError && e.status === 404) return empty;
        throw e;
      })
    : empty;
  const welcome_channels = spec.welcomeScreen.channels.map((c) => ({
    channel_id: channelId(c.channel),
    description: c.description,
    emoji_id: null,
    emoji_name: c.emoji,
  }));
  const kept = have.welcome_channels.filter((h) => !welcome_channels.some((w) => w.channel_id === h.channel_id));
  const body = {
    enabled: spec.welcomeScreen.enabled,
    description: spec.welcomeScreen.description,
    welcome_channels: [...welcome_channels, ...kept].slice(0, 5),
  };
  const same =
    have.description === body.description &&
    stable(have.welcome_channels.map(({ channel_id, description, emoji_name }) => ({ channel_id, description, emoji_name }))) ===
      stable(body.welcome_channels.map(({ channel_id, description, emoji_name }) => ({ channel_id, description, emoji_name })));
  // Discord doesn't report "enabled" back, so a matching screen counts as done.
  if (!same) await change('~ welcome screen', () => call('PATCH', `/guilds/${G}/welcome-screen`, body));
}

// ---------- emojis and stickers ----------

// Matched by name (or a former name, which then gets renamed). Discord can't swap an emoji's or a sticker's
// picture, so a new picture goes up under a new name, and the old one leaves through "remove".
const haveEmojis = await get(`/guilds/${G}/emojis`, z.array(z.object({ id: z.string(), name: z.string().nullable() })));
for (const want of expressions.emojis) {
  const have = haveEmojis.find((e) => e.name === want.name) ?? haveEmojis.find((e) => e.name !== null && want.renamedFrom.includes(e.name));
  if (have) {
    if (have.name !== want.name)
      await change(`~ emoji ${have.name} -> ${want.name}`, () => call('PATCH', `/guilds/${G}/emojis/${have.id}`, { name: want.name }));
    continue;
  }
  const image = `data:image/${want.type};base64,${want.buf.toString('base64')}`;
  await change(`+ emoji ${want.name}${want.animated ? ' (animated)' : ''}`, () =>
    call('POST', `/guilds/${G}/emojis`, { name: want.name, image }),
  );
}

const haveStickers = await get(
  `/guilds/${G}/stickers`,
  z.array(z.object({ id: z.string(), name: z.string(), description: z.string().nullable(), tags: z.string() })),
);
for (const want of expressions.stickers) {
  const have = haveStickers.find((s) => s.name === want.name) ?? haveStickers.find((s) => want.renamedFrom.includes(s.name));
  if (have) {
    const diff = [
      have.name !== want.name && `name ${have.name} -> ${want.name}`,
      have.description !== want.description && 'description',
      have.tags !== want.tag && `tag ${have.tags} -> ${want.tag}`,
    ].filter((d): d is string => typeof d === 'string');
    if (diff.length)
      await change(`~ sticker ${want.name}: ${diff.join(', ')}`, () =>
        call('PATCH', `/guilds/${G}/stickers/${have.id}`, { name: want.name, description: want.description, tags: want.tag }),
      );
    continue;
  }
  await change(`+ sticker ${want.name}${want.animated ? ' (animated)' : ''}`, () => {
    const form = new FormData();
    form.set('name', want.name);
    form.set('description', want.description);
    form.set('tags', want.tag);
    form.set('file', new Blob([new Uint8Array(want.buf)], { type: 'image/png' }), want.file.slice(want.file.lastIndexOf('/') + 1));
    return call('POST', `/guilds/${G}/stickers`, form);
  });
}

for (const r of spec.remove) {
  if (r.type !== 'emoji' && r.type !== 'sticker') continue;
  const have = (r.type === 'emoji' ? haveEmojis : haveStickers).find((x) => x.id === r.id);
  if (!have) continue;
  if (have.name !== r.name) {
    console.log(`! Not deleting ${r.type} ${r.id}: it's now "${have.name}", not "${r.name}".`);
    continue;
  }
  await change(`- ${r.type} ${r.name} (${r.id})`, () => call('DELETE', `/guilds/${G}/${r.type}s/${r.id}`));
}

// ---------- icon ----------

if (!guild.icon || forceIcon) {
  const svg = readFileSync(new URL(spec.guild.icon, here), 'utf8');
  const png = new Resvg(svg).render().asPng();
  await change(`~ server icon from ${spec.guild.icon}`, () =>
    call('PATCH', `/guilds/${G}`, { icon: `data:image/png;base64,${png.toString('base64')}` }),
  );
}

console.log(
  changes
    ? `\n${changes} change${changes === 1 ? '' : 's'}${dryRun ? ' to make (dry run, nothing sent)' : ' made'}.`
    : '\nUp to date: nothing to change.',
);
