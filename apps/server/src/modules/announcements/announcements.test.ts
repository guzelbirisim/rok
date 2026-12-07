import type { ChangelogEntry } from '@rok/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Database } from '../../db/client';
import { createTestDb } from '../../db/testing';
import { DiscordApi } from '../../platform/discord';
import { testEnv } from '../../testing';
import { releaseAnnouncements } from './schema';
import { ANNOUNCEMENTS_CHANNEL_ID, type AnnounceMode, ReleaseAnnouncer } from './service';

const NOW = Date.parse('2026-12-07T10:00:00Z');
const SITE = 'https://rok.guzelbirisim.com';
const CHANGELOG: ChangelogEntry[] = [
  { id: '2026-12-06.2', notes: ['Clocks pause while Rok restarts.', "Settings shows what's new."] },
  { id: '2026-12-06', notes: ['Send emoji reactions.', 'New piece sets.'] },
  { id: '2026-11-01', notes: ['Old news.', 'Older news.'] },
];

interface Call {
  method: string;
  path: string;
  body?: { embeds?: { description?: string; title?: string; url?: string }[]; allowed_mentions?: unknown };
}

let database: Database | null = null;

afterEach(() => {
  database?.sqlite.close();
  database = null;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/**
 * The announcer on a real Discord client whose HTTP goes to a fake Discord: #announcements is an announcement
 * channel (`channelType`), posts get ids m1, m2…; `answer` overrides a reply (or throws, like the network).
 */
async function setup(mode: AnnounceMode, options: { channelType?: number; answer?: (call: Call) => Response | undefined } = {}) {
  database ??= await createTestDb();
  const calls: Call[] = [];
  let posted = 0;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const call: Call = { method: init.method ?? 'GET', path: url.replace('https://discord.com/api/v10', '') };
    if (typeof init.body === 'string') call.body = JSON.parse(init.body);
    calls.push(call);
    const answer = options.answer?.(call);
    if (answer) return answer;
    if (call.method === 'GET') return Response.json({ id: ANNOUNCEMENTS_CHANNEL_ID, type: options.channelType ?? 5 });
    if (call.path.endsWith('/crosspost')) return Response.json({ id: 'crossposted' });
    return Response.json({ id: `m${++posted}` });
  });
  const log = vi.fn();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const announcer = new ReleaseAnnouncer({
    db: database.db,
    discord: new DiscordApi(testEnv),
    time: { now: () => NOW },
    mode,
    siteUrl: SITE,
    changelog: CHANGELOG,
    log,
  });
  const recorded = () => database?.db.select().from(releaseAnnouncements).all() ?? [];
  return { announcer, calls, log, recorded };
}

const posts = (calls: Call[]) => calls.filter((c) => c.method === 'POST' && c.path.endsWith('/messages'));

describe('release announcements', () => {
  it('posts nothing unless ANNOUNCE_RELEASES turns it on', async () => {
    const { announcer, calls, recorded } = await setup('off');
    await announcer.announce();
    expect(calls).toEqual([]);
    expect(recorded()).toEqual([]);
  });

  it('posts each recent release once, oldest first, in English, and publishes it', async () => {
    const { announcer, calls, recorded } = await setup('post');
    await announcer.announce();

    const sent = posts(calls);
    expect(sent.map((c) => c.path)).toEqual([
      `/channels/${ANNOUNCEMENTS_CHANNEL_ID}/messages`,
      `/channels/${ANNOUNCEMENTS_CHANNEL_ID}/messages`,
    ]);
    const [first, second] = sent.map((c) => c.body?.embeds?.[0]);
    expect(first?.description).toBe(
      ['**December 6, 2026**', '• Send emoji reactions.', '• New piece sets.', '', `Play now: ${SITE}`].join('\n'),
    );
    expect(second?.description).toContain("• Settings shows what's new.");
    expect(first).toMatchObject({ title: "What's new in Rok", url: SITE });
    expect(sent[0]?.body?.allowed_mentions).toEqual({ parse: [] });
    expect(calls.filter((c) => c.path.endsWith('/crosspost')).map((c) => c.path)).toEqual([
      `/channels/${ANNOUNCEMENTS_CHANNEL_ID}/messages/m1/crosspost`,
      `/channels/${ANNOUNCEMENTS_CHANNEL_ID}/messages/m2/crosspost`,
    ]);
    expect(recorded().map((r) => [r.id, r.messageId])).toEqual([
      ['2026-12-06', 'm1'],
      ['2026-12-06.2', 'm2'],
    ]);

    // The next start (same database) has nothing left to post.
    const again = await setup('post');
    await again.announcer.announce();
    expect(posts(again.calls)).toEqual([]);
  });

  it('only logs in a dry run', async () => {
    const { announcer, calls, log, recorded } = await setup('dry-run');
    await announcer.announce();
    expect(calls).toEqual([]);
    expect(recorded()).toEqual([]);
    expect(log).toHaveBeenCalledTimes(2);
    expect(log.mock.calls[0]?.[0]).toContain('Send emoji reactions.');
  });

  it("doesn't publish in a plain text channel", async () => {
    const { announcer, calls } = await setup('post', { channelType: 0 });
    await announcer.announce();
    expect(posts(calls)).toHaveLength(2);
    expect(calls.some((c) => c.path.endsWith('/crosspost'))).toBe(false);
  });

  it('tries again on the next start when Discord refused the post', async () => {
    const refused = await setup('post', {
      answer: (c) => (c.method === 'POST' ? Response.json({ code: 50013 }, { status: 403 }) : undefined),
    });
    await refused.announcer.announce();
    expect(posts(refused.calls)).toHaveLength(1);
    expect(refused.recorded()).toEqual([]);

    const next = await setup('post');
    await next.announcer.announce();
    expect(posts(next.calls)).toHaveLength(2);
  });

  it('never posts twice when it could not tell whether Discord took the post', async () => {
    const lost = await setup('post', {
      answer: (c) => {
        if (c.method === 'POST' && c.path.endsWith('/messages')) throw new TypeError('fetch failed');
        return undefined;
      },
    });
    await lost.announcer.announce();
    expect(lost.recorded().map((r) => [r.id, r.messageId])).toEqual([['2026-12-06', null]]);

    const next = await setup('post');
    await next.announcer.announce();
    expect(posts(next.calls).map((c) => c.body?.embeds?.[0]?.description?.split('\n')[1])).toEqual(['• Clocks pause while Rok restarts.']);
    expect(next.recorded().map((r) => r.id)).toEqual(['2026-12-06', '2026-12-06.2']);
  });
});
