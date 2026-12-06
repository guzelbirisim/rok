import { jwtVerify, SignJWT } from 'jose';

/** Audiences keep the two kinds of token signed with the same key from passing as each other. */
const SESSION_AUDIENCE = 'rok:session';
const STATE_AUDIENCE = 'rok:oauth-state';

/** Stateless session tokens (HS256 JWT): Bearer on HTTP, `connectionParams.token` on WebSockets. */
export class SessionTokens {
  private readonly key: Uint8Array;

  constructor(secret: string) {
    this.key = new TextEncoder().encode(secret);
  }

  sign(userId: string): Promise<string> {
    return new SignJWT({})
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setAudience(SESSION_AUDIENCE)
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime('30d')
      .sign(this.key);
  }

  /**
   * User id for a valid session token, else null. Sessions signed before audiences existed have no
   * `aud` and stay valid until they expire (30 days), so nobody is signed out by the update; state
   * tokens never had a `sub`.
   */
  async verify(token: string): Promise<string | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, { algorithms: ['HS256'] });
      if (payload.aud !== undefined && payload.aud !== SESSION_AUDIENCE) return null;
      return payload.sub ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Short-lived signed OAuth `state`: where to return after login, plus a nonce that must match
   * the cookie set on the browser that started the login (stops login CSRF).
   */
  signState(returnTo: string, nonce: string): Promise<string> {
    return new SignJWT({ returnTo, nonce })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setAudience(STATE_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime('10m')
      .sign(this.key);
  }

  /** Also takes a state signed by the previous release (no `aud`, never a `sub`), so a sign-in in flight survives an update. */
  async verifyState(state: string): Promise<{ returnTo: string; nonce: string } | null> {
    try {
      const { payload } = await jwtVerify(state, this.key, { algorithms: ['HS256'] });
      if (payload.aud === undefined ? payload.sub !== undefined : payload.aud !== STATE_AUDIENCE) return null;
      if (typeof payload.returnTo !== 'string' || typeof payload.nonce !== 'string') return null;
      return { returnTo: payload.returnTo, nonce: payload.nonce };
    } catch {
      return null;
    }
  }
}
