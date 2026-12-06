import type { PublicUser } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { resolveStartupSession, type StartupDeps, signInUntilReachable } from './startupSession';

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

describe('signInUntilReachable', () => {
  const offline = new TypeError('Failed to fetch');

  /** A server that's down (restarting) for the first `downFor` sign-ins, then answers. */
  function restartingServer(downFor: number) {
    let calls = 0;
    return {
      deps: deps({
        readStoredToken: () => 't1',
        loadUser: () => (++calls <= downFor ? Promise.reject(offline) : Promise.resolve(alice)),
      }),
      calls: () => calls,
    };
  }

  it('signs in by itself once a restarting server answers again', async () => {
    const server = restartingServer(2);
    const sleeps: number[] = [];
    const reports: string[] = [];
    await signInUntilReachable(
      server.deps,
      { isUnreachable: (e) => e === offline, isCurrent: () => true, sleep: async (ms) => void sleeps.push(ms) },
      (result) => void reports.push(result.status),
    );
    expect(reports).toEqual(['error', 'error', 'signedIn']);
    expect(sleeps).toEqual([1000, 2000]);
  });

  it('stops when a newer sign-in takes over while waiting', async () => {
    const server = restartingServer(5);
    let current = true;
    const reports: string[] = [];
    await signInUntilReachable(
      server.deps,
      {
        isUnreachable: (e) => e === offline,
        isCurrent: () => current,
        sleep: async () => {
          current = false;
        },
      },
      (result) => void reports.push(result.status),
    );
    expect(reports).toEqual(['error']);
    expect(server.calls()).toBe(1);
  });

  it("doesn't retry a failure Rok answered, like a refused Discord sign-in", async () => {
    const denied = new Error('User denied');
    const sleeps: number[] = [];
    const reports: unknown[] = [];
    await signInUntilReachable(
      deps({ isDiscord: true, signInWithDiscord: () => Promise.reject(denied) }),
      { isUnreachable: (e) => e === offline, isCurrent: () => true, sleep: async (ms) => void sleeps.push(ms) },
      (result) => void reports.push(result),
    );
    expect(reports).toEqual([{ status: 'error', error: denied }]);
    expect(sleeps).toEqual([]);
  });
});
