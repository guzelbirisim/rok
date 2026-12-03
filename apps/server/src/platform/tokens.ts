import { jwtVerify, SignJWT } from 'jose';

/** Stateless session tokens (HS256 JWT): Bearer on HTTP, `connectionParams.token` on WebSockets. */
export class SessionTokens {
  private readonly key: Uint8Array;

  constructor(secret: string) {
    this.key = new TextEncoder().encode(secret);
  }

  sign(userId: string): Promise<string> {
    return new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setIssuedAt().setExpirationTime('30d').sign(this.key);
  }

  /** User id for a valid token, else null. */
  async verify(token: string): Promise<string | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, { algorithms: ['HS256'] });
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
    return new SignJWT({ returnTo, nonce }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('10m').sign(this.key);
  }

  async verifyState(state: string): Promise<{ returnTo: string; nonce: string } | null> {
    try {
      const { payload } = await jwtVerify(state, this.key, { algorithms: ['HS256'] });
      if (typeof payload.returnTo !== 'string' || typeof payload.nonce !== 'string') return null;
      return { returnTo: payload.returnTo, nonce: payload.nonce };
    } catch {
      return null;
    }
  }
}
