import type { PublicUser } from '@chessdc/shared';
import { describe, expect, it } from 'vitest';
import { resolveStartupSession, type StartupDeps } from './startupSession';

const alice: PublicUser = { id: '1', name: 'Alice', avatarUrl: '/a.png' };
const rejected = new Error('UNAUTHORIZED');

function deps(overrides: Partial<StartupDeps>): StartupDeps {
  return {
    isDiscord: false,
    signInWithDiscord: () => Promise.reject(new Error('not in Discord')),
    readStoredToken: () => null,
    loadUser: () => Promise.resolve(alice),
    isRejectedToken: (e) => e === rejected,
    ...overrides,
  };
}

describe('resolveStartupSession', () => {
  it('signs in with the stored website token', async () => {
    expect(await resolveStartupSession(deps({ readStoredToken: () => 't1' }))).toEqual({ status: 'signedIn', token: 't1', user: alice });
  });

  it('is signed out without a stored token', async () => {
    expect(await resolveStartupSession(deps({}))).toEqual({ status: 'signedOut', rejectedToken: false });
  });

  it('forgets a token the server rejects', async () => {
    const result = await resolveStartupSession(deps({ readStoredToken: () => 'old', loadUser: () => Promise.reject(rejected) }));
    expect(result).toEqual({ status: 'signedOut', rejectedToken: true });
  });

  it('reports other failures instead of hanging on the loading screen', async () => {
    const offline = new TypeError('Failed to fetch');
    const result = await resolveStartupSession(deps({ readStoredToken: () => 't1', loadUser: () => Promise.reject(offline) }));
    expect(result).toEqual({ status: 'error', error: offline });
  });

  it('reports a storage read that throws instead of hanging', async () => {
    const blocked = new DOMException('The operation is insecure.', 'SecurityError');
    const result = await resolveStartupSession(
      deps({
        readStoredToken: () => {
          throw blocked;
        },
      }),
    );
    expect(result).toEqual({ status: 'error', error: blocked });
  });

  it('uses the Discord handshake inside an Activity', async () => {
    const result = await resolveStartupSession(
      deps({ isDiscord: true, signInWithDiscord: () => Promise.resolve({ token: 'd1', user: alice }) }),
    );
    expect(result).toEqual({ status: 'signedIn', token: 'd1', user: alice });
  });

  it('reports a failed Discord handshake', async () => {
    const denied = new Error('User denied');
    const result = await resolveStartupSession(deps({ isDiscord: true, signInWithDiscord: () => Promise.reject(denied) }));
    expect(result).toEqual({ status: 'error', error: denied });
  });
});
