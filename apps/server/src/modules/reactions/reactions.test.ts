import { REACTION_LIMITS, type ReactionPlace, type ReactionView, type StandardConfig } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLiveTestContext, type LiveTestContext, type Player, ROOM, tick } from '../../sessions/testing';
import { createCallerFactory } from '../../trpc/init';
import { appRouter } from '../../trpc/router';
import { userAchievements } from '../achievements/schema';

const createCaller = createCallerFactory(appRouter);
const untimed: StandardConfig = { timeControl: null, color: 'white' };

let t: LiveTestContext;
const feeds: (() => Promise<void>)[] = [];

beforeEach(async () => {
  t = await createLiveTestContext();
});

afterEach(async () => {
  for (const close of feeds.splice(0)) await close();
  await t.close();
});

/** Alice (white) and Bob (black) playing a game in the room. */
async function startGame() {
  const alice = t.signIn('1', 'alice');
  const bob = t.signIn('2', 'bob');
  await alice.join();
  await bob.join();
  const challenge = await alice.api.lobby.challenge({ room: ROOM, to: bob.id, setup: { mode: 'standard', config: untimed } });
  const { sessionId } = await bob.api.lobby.accept({ id: challenge.id });
  return { alice, bob, sessionId };
}

/** Opens `player`'s reaction feed for a game, like the game screen does. */
async function openFeed(player: Player, sessionId: string) {
  const controller = new AbortController();
  const api = createCaller({ user: player.user, services: t.services }, { signal: controller.signal });
  const it = (await api.reactions.watch({ sessionId }))[Symbol.asyncIterator]();
  // The server pulls right away; here the first pull is what opens the feed.
  let pending = it.next();
  await tick();
  // Like the WebSocket server: abort, then keep pulling until the generator has run its `finally`.
  const close = async () => {
    controller.abort();
    for (let r = await pending; !r.done; r = await it.next());
  };
  feeds.push(close);
  return {
    async next(): Promise<ReactionView> {
      const r = await pending;
      if (r.done) throw new Error('Feed ended');
      pending = it.next();
      return r.value;
    },
    close,
  };
}

describe('reactions', () => {
  it('reach everyone watching the game, with the sender’s seat and no position', async () => {
    const { alice, bob, sessionId } = await startGame();
    const carol = t.signIn('3', 'carol');
    await carol.join();
    const aliceFeed = await openFeed(alice, sessionId);
    const bobFeed = await openFeed(bob, sessionId);
    const carolFeed = await openFeed(carol, sessionId);

    await carol.api.reactions.send({ sessionId, emote: 'tomato' });
    await alice.api.reactions.send({ sessionId, emote: 'gg' });

    const fromCarol = await bobFeed.next();
    expect(fromCarol).toEqual({ id: expect.any(String), emote: 'tomato', name: 'carol', seatId: null, mine: false, place: null });
    expect(await bobFeed.next()).toMatchObject({ emote: 'gg', name: 'alice', seatId: 'white', mine: false });
    expect(await aliceFeed.next()).toMatchObject({ emote: 'tomato', mine: false });
    expect(await aliceFeed.next()).toMatchObject({ emote: 'gg', mine: true });
    expect(await carolFeed.next()).toMatchObject({ emote: 'tomato', mine: true });
  });

  it('stay in their own game', async () => {
    const { alice, bob, sessionId } = await startGame();
    const carol = t.signIn('3', 'carol');
    const dave = t.signIn('4', 'dave');
    await carol.join();
    await dave.join();
    const challenge = await carol.api.lobby.challenge({ room: ROOM, to: dave.id, setup: { mode: 'standard', config: untimed } });
    const { sessionId: other } = await dave.api.lobby.accept({ id: challenge.id });
    const bobFeed = await openFeed(bob, sessionId);
    await openFeed(carol, other);
    await openFeed(alice, sessionId);

    await carol.api.reactions.send({ sessionId: other, emote: 'fire' });
    await alice.api.reactions.send({ sessionId, emote: 'heart' });
    expect(await bobFeed.next()).toMatchObject({ emote: 'heart', name: 'alice' });
  });

  it('can only be sent with the game open', async () => {
    const { alice, sessionId } = await startGame();
    await expect(alice.api.reactions.send({ sessionId, emote: 'clap' })).rejects.toMatchObject({ code: 'FORBIDDEN' });

    const feed = await openFeed(alice, sessionId);
    await alice.api.reactions.send({ sessionId, emote: 'clap' });
    await feed.close();
    await expect(alice.api.reactions.send({ sessionId, emote: 'clap' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('are rate limited per sender: a burst, then one every 1.5 s, at most 20 a minute', async () => {
    const { alice, bob, sessionId } = await startGame();
    await openFeed(alice, sessionId);
    await openFeed(bob, sessionId);
    const send = () => alice.api.reactions.send({ sessionId, emote: 'laugh' });

    for (let i = 0; i < REACTION_LIMITS.burst; i++) await send();
    await expect(send()).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    // Someone else's budget is their own.
    await bob.api.reactions.send({ sessionId, emote: 'wow' });

    t.time.advance(REACTION_LIMITS.refillMs);
    await send();
    await expect(send()).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });

    // Sending at the refill pace hits the per-minute cap: 20 within the first minute.
    let sent = REACTION_LIMITS.burst + 1;
    while (sent < REACTION_LIMITS.perMinute) {
      t.time.advance(REACTION_LIMITS.refillMs);
      await send();
      sent += 1;
    }
    t.time.advance(REACTION_LIMITS.refillMs);
    await expect(send()).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
  });

  it('show a player’s spot to everyone, a spectator’s only to spectators', async () => {
    const { alice, bob, sessionId } = await startGame();
    const carol = t.signIn('3', 'carol');
    const dave = t.signIn('4', 'dave');
    await carol.join();
    await dave.join();
    const feeds = {
      alice: await openFeed(alice, sessionId),
      bob: await openFeed(bob, sessionId),
      carol: await openFeed(carol, sessionId),
      dave: await openFeed(dave, sessionId),
    };
    const onE4: ReactionPlace = { on: 'board', x: 0.56, y: 0.56 };
    const byTheSide: ReactionPlace = { on: 'frame', x: 0, y: 0.3 };

    await carol.api.reactions.send({ sessionId, emote: 'tomato', place: onE4 });
    expect(await feeds.alice.next()).toMatchObject({ emote: 'tomato', place: null });
    expect(await feeds.bob.next()).toMatchObject({ emote: 'tomato', place: null });
    expect(await feeds.carol.next()).toMatchObject({ emote: 'tomato', place: onE4, mine: true });
    expect(await feeds.dave.next()).toMatchObject({ emote: 'tomato', place: onE4 });

    // A spot on the frame could still point along a rank, so it goes the same way.
    await carol.api.reactions.send({ sessionId, sticker: 'wow', place: byTheSide });
    expect(await feeds.alice.next()).toMatchObject({ sticker: 'wow', place: null });
    expect(await feeds.bob.next()).toMatchObject({ sticker: 'wow', place: null });
    expect(await feeds.carol.next()).toMatchObject({ sticker: 'wow', place: byTheSide });
    expect(await feeds.dave.next()).toMatchObject({ sticker: 'wow', place: byTheSide });

    await alice.api.reactions.send({ sessionId, emote: 'fire', place: onE4 });
    for (const feed of Object.values(feeds)) expect(await feed.next()).toMatchObject({ emote: 'fire', place: onE4 });
  });

  it('are only for the players and people in the game’s room', async () => {
    const { alice, sessionId } = await startGame();
    const outsider = t.signIn('3', 'eve');
    const watch = (await outsider.api.reactions.watch({ sessionId }))[Symbol.asyncIterator]();
    await expect(watch.next()).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(outsider.api.reactions.send({ sessionId, emote: 'tomato' })).rejects.toMatchObject({ code: 'FORBIDDEN' });

    // In the room, a spectator may react; once they leave, they can't send any more.
    const room = await outsider.join();
    const aliceFeed = await openFeed(alice, sessionId);
    await openFeed(outsider, sessionId);
    await outsider.api.reactions.send({ sessionId, emote: 'clap' });
    expect(await aliceFeed.next()).toMatchObject({ emote: 'clap', name: 'eve' });
    await room.leave();
    await tick();
    t.time.advance(REACTION_LIMITS.refillMs);
    await expect(outsider.api.reactions.send({ sessionId, emote: 'clap' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('keep a player’s spot from the other players when more than two play (Hand and brain)', async () => {
    const [wb, wh, bb, bh] = [t.signIn('1', 'ann'), t.signIn('2', 'ben'), t.signIn('3', 'cat'), t.signIn('4', 'dan')] as const;
    const fan = t.signIn('5', 'fan');
    for (const p of [wb, wh, bb, bh, fan]) await p.join();
    const { id } = await wb.api.sessions.create({ room: ROOM, setup: { mode: 'handbrain', config: { timeControl: null } } });
    await wh.api.sessions.sit({ id, seatId: 'white-hand' });
    await bb.api.sessions.sit({ id, seatId: 'black-brain' });
    await bh.api.sessions.sit({ id, seatId: 'black-hand' });
    for (const p of [wh, bb, bh]) await p.api.sessions.ready({ id, ready: true });
    await wb.api.sessions.start({ id });
    const feeds = {
      wb: await openFeed(wb, id),
      wh: await openFeed(wh, id),
      bh: await openFeed(bh, id),
      fan: await openFeed(fan, id),
    };
    const onE4: ReactionPlace = { on: 'board', x: 0.56, y: 0.56 };

    // The brain can't point the hand at a square: every other player gets it on the frame.
    await wb.api.reactions.send({ sessionId: id, emote: 'fire', place: onE4 });
    expect(await feeds.wh.next()).toMatchObject({ emote: 'fire', seatId: 'white-brain', place: null });
    expect(await feeds.bh.next()).toMatchObject({ emote: 'fire', place: null });
    expect(await feeds.wb.next()).toMatchObject({ emote: 'fire', place: onE4, mine: true });
    expect(await feeds.fan.next()).toMatchObject({ emote: 'fire', place: onE4 });
  });

  it('take stickers only from packs the sender owns', async () => {
    const { alice, bob, sessionId } = await startGame();
    const bobFeed = await openFeed(bob, sessionId);
    await openFeed(alice, sessionId);

    await alice.api.reactions.send({ sessionId, sticker: 'gg' });
    expect(await bobFeed.next()).toMatchObject({ sticker: 'gg', name: 'alice', place: null });
    await expect(alice.api.reactions.send({ sessionId, sticker: 'brilliant' })).rejects.toMatchObject({ code: 'FORBIDDEN' });

    t.services.db.insert(userAchievements).values({ userId: alice.id, achievementId: 'first-win', unlockedAt: 0 }).run();
    await alice.api.reactions.send({ sessionId, sticker: 'brilliant' });
    expect(await bobFeed.next()).toMatchObject({ sticker: 'brilliant' });
    // Still locked: the party pack comes with a different achievement.
    t.time.advance(REACTION_LIMITS.refillMs);
    await expect(alice.api.reactions.send({ sessionId, sticker: 'party' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('count stickers against the same rate limit as emotes', async () => {
    const { alice, sessionId } = await startGame();
    await openFeed(alice, sessionId);
    await alice.api.reactions.send({ sessionId, emote: 'clap' });
    await alice.api.reactions.send({ sessionId, sticker: 'laughing' });
    await alice.api.reactions.send({ sessionId, emote: 'heart' });
    await expect(alice.api.reactions.send({ sessionId, sticker: 'gg' })).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
  });
});
