import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTVerifyGetKey } from 'jose';
import type { AppConfig } from './config.ts';
import { ACCESS_JWT_HEADER } from './auth.ts';

export const TEST_TEAM = 'testteam';
export const TEST_AUD = 'test-aud';

export const TEST_INTERNAL_SECRET = 'test-internal-secret-0123456789abcdef';

export const testConfig: AppConfig = {
  auth: { mode: 'access', team: TEST_TEAM, aud: TEST_AUD, serviceTokens: {} },
  dataDir: ':memory:',
  internalSecret: TEST_INTERNAL_SECRET,
};

export interface TestAccess {
  keys: JWTVerifyGetKey;
  /** A signed Access application token. Override claims to make it invalid. */
  token(email: string, claims?: { aud?: string; iss?: string; type?: string; exp?: number | string; key?: CryptoKey }): Promise<string>;
  /** A signed Access service token (`common_name` = client id, no email). */
  serviceToken(clientId: string): Promise<string>;
  /** The header Access adds to a request it admits, for a user. */
  headers(email: string, extra?: Record<string, string>): Promise<Record<string, string>>;
}

/** A throwaway Access key pair for tests: verifying keys for the kit, and a signer. */
export async function createTestAccess(): Promise<TestAccess> {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), alg: 'RS256', kid: 'test' };
  const token: TestAccess['token'] = (email, claims = {}) =>
    new SignJWT({ email, type: claims.type ?? 'app' })
      .setProtectedHeader({ alg: 'RS256', kid: 'test' })
      .setIssuer(claims.iss ?? `https://${TEST_TEAM}.cloudflareaccess.com`)
      .setAudience(claims.aud ?? TEST_AUD)
      .setSubject(`sub-${email}`)
      .setIssuedAt()
      .setExpirationTime(claims.exp ?? '5m')
      .sign(claims.key ?? privateKey);
  const serviceToken: TestAccess['serviceToken'] = (clientId) =>
    new SignJWT({ type: 'app', common_name: clientId })
      .setProtectedHeader({ alg: 'RS256', kid: 'test' })
      .setIssuer(`https://${TEST_TEAM}.cloudflareaccess.com`)
      .setAudience(TEST_AUD)
      .setSubject('')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey);
  return {
    keys: createLocalJWKSet({ keys: [jwk] }),
    token,
    serviceToken,
    headers: async (email, extra = {}) => ({
      [ACCESS_JWT_HEADER]: await token(email),
      ...extra,
    }),
  };
}

/** Calls one JSON-RPC method on a tool's `/mcp` the way a non-browser client does, and returns the `result`. */
export async function mcpRequest(
  app: { request(path: string, init: RequestInit): Response | Promise<Response> },
  headers: Record<string, string>,
  method: string,
  params: unknown = {},
): Promise<{ status: number; result?: any; error?: any }> {
  const res = await app.request('/mcp', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const text = await res.text();
  const data = text.startsWith('{') ? text : text.split('\n').find((l) => l.startsWith('data:'))?.slice(5);
  const body = data ? JSON.parse(data) : {};
  return { status: res.status, result: body.result, error: body.error };
}

export { INTERNAL_ASSERTION_HEADER, signInternalAssertion } from './internal.ts';
