import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose';
import type { MiddlewareHandler } from 'hono';
import type { AuthConfig, ServiceTokens } from './config.ts';
import type { KitEnv } from './types.ts';
import type { UserStore } from './db.ts';

export const ACCESS_JWT_HEADER = 'Cf-Access-Jwt-Assertion';

/** Who a request is from, as proven by the authenticator. */
export interface Identity {
  email: string;
  sub: string | null;
  /** True for an Access service token (a script or app acting as the user it is mapped to), never for a human login. */
  service?: true;
}

/** Resolves a request to an identity, or null to refuse it with 401. */
export type Authenticator = (request: Request) => Promise<Identity | null>;

/** The team's signing keys could not be fetched: a fault upstream, not a bad token. */
export class AccessKeysUnavailableError extends Error {
  constructor(cause: unknown) {
    super(`Access signing keys unavailable: ${(cause as Error).message}`, { cause });
    this.name = 'AccessKeysUnavailableError';
  }
}

/**
 * Requires the application token Cloudflare Access adds to each request it
 * admits: RS256, signed by one of the team's keys, issued by the team for this
 * application's AUD, unexpired. A user token carries an email. A service token
 * carries only its client id (`common_name`) and acts as the user `serviceTokens`
 * maps it to; an unmapped one is refused. `keys` replaces the team's remote key
 * set (tests).
 */
export function accessAuthenticator(
  config: { team: string; aud: string; serviceTokens: ServiceTokens },
  keys?: JWTVerifyGetKey,
): Authenticator {
  const issuer = `https://${config.team}.cloudflareaccess.com`;
  const getKey = keys ?? createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer));
  return async (request) => {
    const token = request.headers.get(ACCESS_JWT_HEADER);
    if (!token) return null;
    try {
      const { payload } = await jwtVerify(token, getKey, {
        issuer,
        audience: config.aud,
        algorithms: ['RS256'],
        requiredClaims: ['exp'],
      });
      if (payload.type !== 'app') return null;
      if (typeof payload.email === 'string' && payload.email !== '') {
        return { email: payload.email.toLowerCase(), sub: typeof payload.sub === 'string' ? payload.sub : null };
      }
      const clientId = payload.common_name;
      if (typeof clientId !== 'string' || !Object.hasOwn(config.serviceTokens, clientId)) return null;
      return { email: config.serviceTokens[clientId]!, sub: null, service: true };
    } catch (err) {
      if (isKeySetFailure(err)) throw new AccessKeysUnavailableError(err);
      return null;
    }
  };
}

function isKeySetFailure(err: unknown): boolean {
  if (!(err instanceof errors.JOSEError)) return true;
  return err instanceof errors.JWKSTimeout || err instanceof errors.JWKSInvalid || err.code === 'ERR_JOSE_GENERIC';
}

/**
 * Local-only: every request is one fixed user. Requests that came through
 * Cloudflare (`Cf-Ray`) are refused, so a deployment that sets AUTH_MODE=dev
 * by mistake is not an open door.
 */
export function devAuthenticator(email: string): Authenticator {
  return async (request) => {
    if (request.headers.has('cf-ray') || request.headers.has(ACCESS_JWT_HEADER)) return null;
    return { email, sub: null };
  };
}

export function createAuthenticator(config: AuthConfig, keys?: JWTVerifyGetKey): Authenticator {
  return config.mode === 'dev' ? devAuthenticator(config.email) : accessAuthenticator(config, keys);
}

/** 401 unless the authenticator proves an identity; later handlers read the `user` row. */
export function requireUser(authenticate: Authenticator, users: UserStore): MiddlewareHandler<KitEnv> {
  return async (c, next) => {
    const identity = await authenticate(c.req.raw);
    if (!identity) return c.json({ error: 'unauthorized' }, 401);
    c.set('user', identity.service ? { ...users.upsert(identity), service: true } : users.upsert(identity));
    await next();
  };
}
