import { expect, it } from 'vitest';
import { hubTopic } from '../../platform/presence';
import { createLiveTestContext } from '../../sessions/testing';

it('tells a player who left a game the others play on, so their page stops offering the way back', async () => {
  const t = await createLiveTestContext();
  const players = ['1', '2', '3', '4'].map((id) => t.signIn(id));
  const config = { variant: 'ffa', timeControl: { initialMs: 60_000, incrementMs: 0 } };
  const sessionId = t.services.sessions.startMatch({
    mode: 'fourplayer',
    config,
    players: players.map((p) => p.user),
    roomId: null,
    guildId: null,
    origin: { kind: 'external', source: 'test' },
  });
  expect(t.services.hub.view('1').sessionId).toBe(sessionId);
  const told = t.services.events.changes(hubTopic('1'), undefined);
  await players[0]!.api.sessions.leave({ id: sessionId });
  await told.next();
  expect(t.services.hub.view('1').sessionId).toBeNull();
  expect(t.services.hub.view('2').sessionId).toBe(sessionId);
  told.close();
  await t.close();
});
