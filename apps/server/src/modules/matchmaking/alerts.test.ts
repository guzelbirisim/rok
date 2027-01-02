import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createLiveTestContext, type LiveTestContext, type Player } from '../../sessions/testing';
import { ALERT_GAP_MS, ALERTS_PER_DAY, SEARCHER_GAP_MS } from './alerts';
import { ALERT_AFTER_MS } from './service';

let t: LiveTestContext;
let sent: { to: string; content: string }[];
let refuse: string | null;

beforeEach(async () => {
  t = await createLiveTestContext();
  sent = [];
  refuse = null;
  vi.spyOn(t.base.discord, 'sendDirectMessage').mockImplementation(async (to, message) => {
    sent.push({ to, content: message.content ?? '' });
    return to === refuse ? null : { id: 'm' };
  });
});
afterEach(() => t.close());

/** A player who turned alerts on; the hello is forgotten. */
async function listener(id: string, level: 'new' | 'casual' | 'strong' = 'casual'): Promise<Player> {
  const player = t.signIn(id, `user${id}`);
  await player.api.hub.setPrefs({ startLevel: level });
  await player.api.hub.setReminder({ kind: 'opponent', on: true });
  sent = [];
  return player;
}

/** `id` searches long enough to be worth telling others, then gives up. Returns who was told. */
async function search(id: string): Promise<string[]> {
  const player = t.signIn(id, `user${id}`);
  const { leave } = await player.online();
  await player.api.hub.search({ times: ['3+2', '5+0'] });
  const before = sent.length;
  t.time.advance(ALERT_AFTER_MS);
  await t.services.opponentAlerts.idle();
  await player.api.hub.stopSearch();
  await leave();
  return sent.slice(before).map((m) => m.to);
}

it('tells free players near that rating, without saying who is looking', async () => {
  await listener('1');
  await listener('2', 'strong');
  const blocker = await listener('3');
  await blocker.api.safety.block({ userId: '9' }).catch(() => undefined);
  t.signIn('9', 'user9');
  await blocker.api.safety.block({ userId: '9' });
  expect(await search('9')).toEqual(['1']);
  expect(sent[0]!.content).toContain('3+2 or 5+0');
  expect(sent[0]!.content).not.toContain('user9');
});

it('stays quiet when an opponent is found right away', async () => {
  await listener('1');
  const [a, b] = [t.signIn('8'), t.signIn('9')];
  for (const p of [a, b]) await p.online();
  for (const p of [a, b]) await p.api.hub.search({ times: ['5+0'] });
  t.time.advance(ALERT_AFTER_MS);
  await t.services.opponentAlerts.idle();
  expect(sent).toEqual([]);
});

it('limits how often a searcher sets alerts off and how many one player gets', async () => {
  await listener('1');
  expect(await search('9')).toEqual(['1']);
  // The same searcher again at once, then others: too soon for the player.
  expect(await search('9')).toEqual([]);
  expect(await search('8')).toEqual([]);
  // From here on one day: the first counted already if the clock hasn't passed midnight.
  let got = 1;
  const day = () => Math.floor(t.time.now() / 86_400_000);
  const start = day();
  for (let i = 0; i < 6; i++) {
    t.time.advance(ALERT_GAP_MS + 1_000);
    if (day() !== start) break;
    got += (await search(String(20 + i))).length;
  }
  expect(got).toBeLessThanOrEqual(ALERTS_PER_DAY);
  t.time.advance(86_400_000);
  expect(await search('9')).toEqual(['1']);
  expect(SEARCHER_GAP_MS).toBeLessThan(ALERT_GAP_MS);
});

it('tells each player once when two searches wait at the same time', async () => {
  await listener('1');
  await listener('2');
  for (const [id, clock] of [
    ['8', '3+2'],
    ['9', '10+0'],
  ] as const) {
    const player = t.signIn(id);
    await player.online();
    await player.api.hub.search({ times: [clock] });
  }
  t.time.advance(ALERT_AFTER_MS);
  await t.services.opponentAlerts.idle();
  expect(sent.map((m) => m.to).sort()).toEqual(['1', '2']);
});

it('still goes out while others keep starting and stopping their searches', async () => {
  await listener('1');
  const [waiting, restless] = [t.signIn('9'), t.signIn('8')];
  for (const p of [waiting, restless]) await p.online();
  await waiting.api.hub.search({ times: ['5+0'] });
  for (let i = 0; i < 5; i++) {
    await restless.api.hub.search({ times: ['10+0'] });
    t.time.advance(2_000);
    await restless.api.hub.stopSearch();
    t.time.advance(2_000);
  }
  await t.services.opponentAlerts.idle();
  expect(sent.map((m) => m.to)).toEqual(['1']);
});

it('turns off when Discord refuses a message, and never turns on without the hello', async () => {
  const a = await listener('1');
  refuse = '1';
  await search('9');
  expect(await a.api.hub.reminders()).toMatchObject({ opponent: false });
  t.time.advance(60_000);
  await expect(a.api.hub.setReminder({ kind: 'opponent', on: true })).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
  expect(await a.api.hub.reminders()).toMatchObject({ opponent: false });
});
