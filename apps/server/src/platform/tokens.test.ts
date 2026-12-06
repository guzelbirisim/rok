import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { SessionTokens } from './tokens';

const secret = 'test-secret-test-secret-test-secret!';
const tokens = new SessionTokens(secret);

describe('SessionTokens', () => {
  it('keeps session and OAuth state tokens apart', async () => {
    const session = await tokens.sign('42');
    const state = await tokens.signState('/play', 'nonce');
    expect(await tokens.verify(session)).toBe('42');
    expect(await tokens.verifyState(state)).toEqual({ returnTo: '/play', nonce: 'nonce' });
    expect(await tokens.verifyState(session)).toBeNull();
    // A state token that somehow carried a subject still isn't a session.
    const stateWithSub = await new SignJWT({ returnTo: '/', nonce: 'n' })
      .setProtectedHeader({ alg: 'HS256' })
      .setAudience('rok:oauth-state')
      .setSubject('42')
      .setExpirationTime('10m')
      .sign(new TextEncoder().encode(secret));
    expect(await tokens.verify(stateWithSub)).toBeNull();
    expect(await tokens.verify(state)).toBeNull();
  });

  it('still accepts tokens signed before audiences existed, without mixing them up', async () => {
    const key = new TextEncoder().encode(secret);
    const oldSession = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('42')
      .setIssuedAt()
      .setExpirationTime('30d')
      .sign(key);
    const oldState = await new SignJWT({ returnTo: '/', nonce: 'n' })
      .setProtectedHeader({ alg: 'HS256' })
      .setExpirationTime('10m')
      .sign(key);
    expect(await tokens.verify(oldSession)).toBe('42');
    expect(await tokens.verifyState(oldState)).toEqual({ returnTo: '/', nonce: 'n' });
    expect(await tokens.verify(oldState)).toBeNull();
    const oldSessionWithState = await new SignJWT({ returnTo: '/', nonce: 'n' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('42')
      .setExpirationTime('10m')
      .sign(key);
    expect(await tokens.verifyState(oldSessionWithState)).toBeNull();
  });
});
