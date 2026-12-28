import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeEngine } from '../../engine/testing';
import { type BotMessage, DiscordApiError } from '../../platform/discord';
import { FakeTime } from '../../sessions/testing';
import { createTestContext, type TestContext, type TestUser } from '../../testing';
import { REMIND_BEFORE_MS } from './reminders';
import { DailyService } from './service';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Monday 7 December 2026, noon UTC: daily #7. Reminders go out at 18:00. */
const MONDAY_NOON = Date.UTC(2026, 11, 7, 12);

let t: TestContext;
let time: FakeTime;
let sent: { to: string; message: BotMessage }[];
let deliver: () => Promise<{ id: string } | null>;

/** (Re)starts the daily service on the same database, like a server restart. */
function boot(buttons = true): void {
  t.services.daily.stop();
  t.services.daily = new DailyService({
    ...t.services,
    engine: new FakeEngine(),
    secret: 'test-secret',
    time,
    buttons,
    siteUrl: 'https://rok.example',
  });
}

beforeEach(async () => {
  t = await createTestContext();
  time = new FakeTime();
  time.t = MONDAY_NOON;
  sent = [];
  deliver = async () => ({ id: 'm1' });
  vi.spyOn(t.discord, 'sendDirectMessage').mockImplementation(async (to, message) => {
    sent.push({ to, message });
    return deliver();
  });
  boot();
});

afterEach(async () => {
  await settle();
  await t.services.daily.quality.idle();
  t.services.daily.stop();
  t.close();
});

const settle = () => t.services.daily.reminders.idle();

async function played(p: TestUser) {
  const { number } = await p.api.daily.start();
  await p.api.daily.resign({ number });
}

/** Turns reminders on and forgets the hello. */
async function turnOn(p: TestUser) {
  await p.api.daily.setReminder({ on: true });
  sent = [];
}

/** To the next reminder time, and through its round. */
async function toEvening() {
  time.advance(DAY - REMIND_BEFORE_MS - (time.t % DAY));
  await settle();
}

describe('streak reminders', () => {
  it('are off until turned on, which says hello', async () => {
    const alice = t.signIn('111', 'alice');
    expect(await alice.api.daily.reminder()).toEqual({ on: false });
    expect(await alice.api.daily.setReminder({ on: true })).toEqual({ on: true });
    expect(sent).toMatchObject([{ to: '111', message: { content: expect.stringContaining('Streak reminders are on') } }]);
    // Flipping the switch back and forth sends no second hello.
    expect(await alice.api.daily.setReminder({ on: false })).toEqual({ on: false });
    expect(await alice.api.daily.setReminder({ on: true })).toEqual({ on: true });
    expect(sent).toHaveLength(1);
    expect(await alice.api.daily.reminder()).toEqual({ on: true });
  });

  it('stay off, with a reason, when Discord will not deliver', async () => {
    const alice = t.signIn('111', 'alice');
    for (const fail of [async () => null, () => Promise.reject(new DiscordApiError(403, 'Cannot send messages to this user'))]) {
      deliver = fail;
      await expect(alice.api.daily.setReminder({ on: true })).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
      expect(await alice.api.daily.reminder()).toEqual({ on: false });
    }
  });

  it('go out once, 6 hours before a streak ends, only to those who asked and would lose it', async () => {
    const [asked, didnt, today, none] = ['1', '2', '3', '4'].map((id) => t.signIn(id, `p${id}`)) as [
      TestUser,
      TestUser,
      TestUser,
      TestUser,
    ];
    for (const p of [asked, didnt, today]) await played(p);
    for (const p of [asked, today, none]) await turnOn(p);
    await toEvening(); // #7: everyone with a streak played today
    expect(sent).toEqual([]);

    time.advance(12 * HOUR); // #8, 06:00
    await played(today);
    await toEvening();
    expect(sent.map((s) => s.to)).toEqual(['1']);
    expect(sent[0]?.message.content).toBe(
      "🔥 Your 1 day streak ends in 6 hours. Play today's Daily quest to keep it, win or lose!\n-# You can turn these reminders off in Settings.",
    );
    expect(JSON.stringify(sent[0]?.message.components)).toContain('rok:play:/daily');

    // Not again after a restart that evening, nor on the next days: the streak is gone.
    boot();
    await settle();
    await toEvening();
    await toEvening();
    expect(sent).toHaveLength(1);
  });

  it('go out late when the server was down at the time, and skip a streak a freeze covers', async () => {
    const [alice, bob] = [t.signIn('1', 'alice'), t.signIn('2', 'bob')];
    for (let day = 0; day < 7; day++) {
      if (day >= 5) await played(alice);
      await played(bob);
      time.advance(DAY);
    }
    await turnOn(alice);
    await turnOn(bob);
    t.services.daily.stop();
    time.advance(10 * HOUR); // 22:00
    boot(false);
    await settle();
    expect(sent).toMatchObject([
      { to: '1', message: { content: expect.stringMatching(/2 day streak ends in 2 hours.*\n.*\nhttps:\/\/rok\.example\/daily$/s) } },
    ]);
  });

  it('turn themselves off for someone who blocked Rok, but not over an outage', async () => {
    const [alice, bob] = [t.signIn('1', 'alice'), t.signIn('2', 'bob')];
    for (const p of [alice, bob]) {
      await played(p);
      await turnOn(p);
    }
    time.advance(DAY - 1 * HOUR);
    let n = 0;
    deliver = () => Promise.reject(new DiscordApiError(n++ === 0 ? 403 : 500, 'no'));
    await toEvening();
    expect(sent).toHaveLength(2);
    expect(await alice.api.daily.reminder()).toEqual({ on: false });
    expect(await bob.api.daily.reminder()).toEqual({ on: true });
  });

  it('speak the language they were turned on in', async () => {
    const alice = t.signIn('1', 'alice');
    await played(alice);
    await t.services.daily.reminders.set('1', true, 'tr');
    sent = [];
    time.advance(DAY - 1 * HOUR);
    await toEvening();
    expect(sent[0]?.message.content).toContain('Ayarlar');
  });
});
