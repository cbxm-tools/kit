import { Hono } from 'hono';
import { jwtVerify, SignJWT } from 'jose';
import type { Action, RunAction } from './actions.ts';
import { createApi } from './api.ts';
import { API_PATH, csrf } from './csrf.ts';
import type { UserStore } from './db.ts';
import type { KitEnv, User } from './types.ts';

/** Carries the caller tool's signed statement of which user a call is for. */
export const INTERNAL_ASSERTION_HEADER = 'Cbxm-Internal-Assertion';

/** The port a tool's internal API listens on. Traefik only routes to 3000, so nothing from outside reaches it. */
export const DEFAULT_INTERNAL_PORT = 3001;

/** An assertion is good for this long: long enough for one call, short enough that a captured one is soon useless. */
const ASSERTION_TTL_S = 60;

/**
 * Headers that Cloudflare (cloudflared, Access) or Traefik add to every request
 * they forward. The internal API refuses any request carrying one, so even a
 * misconfigured route to the internal port cannot use it.
 */
const PROXY_HEADERS = ['cf-ray', 'cf-connecting-ip', 'cf-access-jwt-assertion', 'x-forwarded-for', 'x-forwarded-host', 'x-real-ip', 'forwarded'];

const secretKey = (secret: string) => new TextEncoder().encode(secret);

/** A short-lived HS256 token from tool `from` saying "this call to tool `to` is for `email`". */
export function signInternalAssertion(secret: string, claims: { from: string; to: string; email: string }): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(claims.from)
    .setAudience(claims.to)
    .setSubject(claims.email)
    .setIssuedAt()
    .setExpirationTime(`${ASSERTION_TTL_S}s`)
    .sign(secretKey(secret));
}

/**
 * The tool's actions for other tools in this deployment, served on its own
 * port (`INTERNAL_PORT`), never routed by Traefik. A call is authenticated by
 * an `INTERNAL_SECRET`-signed assertion addressed to this tool, not by Access:
 * the caller tool states the user. Requests that came through a proxy are
 * refused, and without a secret every request is.
 */
export function createInternalApi(
  name: string,
  actions: readonly Action<any, any>[],
  run: RunAction,
  users: UserStore,
  secret: string | undefined,
): Hono<KitEnv> {
  const app = new Hono<KitEnv>();
  app.use(async (c, next) => {
    if (PROXY_HEADERS.some((h) => c.req.header(h) !== undefined)) return c.json({ error: 'forbidden' }, 403);
    return next();
  });
  app.use(csrf());
  app.use(async (c, next) => {
    const token = c.req.header(INTERNAL_ASSERTION_HEADER);
    if (!secret || !token) return c.json({ error: 'unauthorized' }, 401);
    let email: string;
    try {
      const { payload } = await jwtVerify(token, secretKey(secret), {
        algorithms: ['HS256'],
        audience: name,
        requiredClaims: ['iss', 'sub', 'iat', 'exp'],
        maxTokenAge: ASSERTION_TTL_S,
      });
      email = String(payload.sub).toLowerCase();
    } catch {
      return c.json({ error: 'unauthorized' }, 401);
    }
    if (!email.includes('@')) return c.json({ error: 'unauthorized' }, 401);
    c.set('user', users.upsert({ email, sub: null }));
    return next();
  });
  app.route(API_PATH, createApi(name, actions, run));
  return app;
}

/** Another tool answered a call with an error. */
export class ToolCallError extends Error {
  constructor(
    readonly tool: string,
    readonly action: string,
    readonly status: number,
    readonly body: string,
  ) {
    super(`${tool}/${action} answered ${status}: ${body.slice(0, 200)}`);
    this.name = 'ToolCallError';
  }
}

/** Runs an action of another tool for a user and returns its JSON result. */
export type CallTool = <T = unknown>(tool: string, user: User, action: string, input?: unknown) => Promise<T>;

export interface ToolCallerOptions {
  from: string;
  secret: string | undefined;
  /** Base URL of a tool's internal API; `{slug}` is replaced. */
  urlTemplate: string;
  fetch?: (url: string, init: RequestInit) => Response | Promise<Response>;
  timeoutMs?: number;
}

export function createToolCaller(options: ToolCallerOptions): CallTool {
  const doFetch = options.fetch ?? ((url, init) => fetch(url, init));
  return async <T>(tool: string, user: User, action: string, input: unknown = {}): Promise<T> => {
    if (!options.secret) throw new Error('INTERNAL_SECRET is not set: this tool cannot call other tools');
    const assertion = await signInternalAssertion(options.secret, { from: options.from, to: tool, email: user.email });
    const res = await doFetch(`${options.urlTemplate.replaceAll('{slug}', tool)}${API_PATH}/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [INTERNAL_ASSERTION_HEADER]: assertion },
      body: JSON.stringify(input ?? {}),
      redirect: 'manual',
      signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
    });
    const text = await res.text();
    if (!res.ok) throw new ToolCallError(tool, action, res.status, text);
    return JSON.parse(text) as T;
  };
}
