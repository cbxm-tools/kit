import type { JWTVerifyGetKey } from 'jose';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import { ASSETS } from './ui/index.ts';
import { ZodError } from 'zod';
import { createApi } from './api.ts';
import { createRunner, ActionError, type Action, type RunAction } from './actions.ts';
import { ACCESS_JWT_HEADER, AccessKeysUnavailableError, createAuthenticator, requireUser, type ExtraAudience } from './auth.ts';
import { configFromEnv, type AppConfig } from './config.ts';
import { API_PATH, csrf, MCP_PATH } from './csrf.ts';
import { openToolDb, type UserDb } from './db.ts';
import { createInternalApi, createToolCaller, DEFAULT_INTERNAL_PORT, type CallTool } from './internal.ts';
import type { Context } from 'hono';
import { initErrorReporting, reportError } from './errors.ts';
import { authInfoFor, createMcp, type McpToolSource } from './mcp.ts';
import { mountPwa } from './pwa.ts';
import { createFeedbackFiler, feedbackAction, FEEDBACK_ACTION, type FeedbackOptions, type FileFeedback } from './feedback.ts';
import type { KitEnv, User } from './types.ts';

export interface KitOptions {
  /** Tool name: the database file and the MCP server name. */
  name: string;
  /** Shown as the installed app's name; defaults to `name`. */
  title?: string;
  /** Directory of `*.sql` migrations. */
  migrations: string;
  /**
   * What the tool can do. Served as MCP tools at `/mcp` and as a JSON API at
   * `/api`; web routes call the same actions through `run`. An action named
   * `summary` (see `Summary`) is shown on the tool's card in the launcher.
   */
  actions?: readonly Action<any, any>[];
  /** More MCP tools than the actions: the launcher serves every tool's actions here. */
  mcpTools?: McpToolSource;
  /** The MCP server's instructions: what the tool is for, in a sentence or two the model reads. */
  instructions?: string;
  /**
   * Access applications other than the deployment's whose tokens this tool
   * accepts, each optionally on some paths only: for a host with its own
   * application in front of it (print). The deployment's `CF_ACCESS_AUD` is
   * always accepted.
   */
  extraAudiences?: readonly ExtraAudience[];
  /**
   * Web routes that take a raw `application/octet-stream` body (uploads),
   * matched exactly. Like `/api`, a request without `Sec-Fetch-Site` (not a
   * browser) is accepted there; a cross-site browser request is still refused.
   */
  rawBodyPaths?: readonly string[];
  /** Sources added to the CSP's `img-src` and `style-src` (e.g. `blob:`). Prefer none. */
  csp?: { imgSrc?: readonly string[]; styleSrc?: readonly string[] };
  /** Defaults to `process.env`. */
  env?: Record<string, string | undefined>;
  /** Overrides what the environment says (tests). */
  config?: AppConfig;
  /** Signing keys in place of the Access team's (tests). */
  keys?: JWTVerifyGetKey;
  /** SQLite path in place of `<DATA_DIR>/<name>.sqlite` (tests). */
  dbPath?: string;
  /**
   * The built-in `submit_feedback` action, served like the tool's own actions.
   * Issues go to `repo` (default `cbxm-tools/<name>`). `false` leaves it out,
   * for a tool that defines its own (the launcher routes to the right tool).
   */
  feedback?: FeedbackOptions | false;
  /** Replaces the network for GitHub feedback issues (tests). */
  feedbackFetch?: (url: string, init: RequestInit) => Response | Promise<Response>;
  /** Replaces the network for `callTool` (tests). */
  internalFetch?: (url: string, init: RequestInit) => Response | Promise<Response>;
}

export interface Kit {
  app: Hono<KitEnv>;
  /** Runs an action for a user: the one path from a web route to tool data. */
  run: RunAction;
  /**
   * The actions for other tools of this deployment: serve it on `INTERNAL_PORT`
   * (never routed by Traefik) when other tools call this one. See `createInternalApi`.
   */
  internal: Hono<KitEnv>;
  /** Runs another tool's action for a user, over that tool's internal API. */
  callTool: CallTool;
  /** Files a feedback report the way `submit_feedback` does; `repo` and `tool` override where it goes and what it names. */
  fileFeedback: FileFeedback;
  /** For background work outside a request (schedulers): every user, and a user's scoped db. */
  system: { users(): User[]; db(user: User): UserDb };
  close(): void;
}

/**
 * The Hono app every tool is built on. In order: security headers, `/healthz`
 * and kit assets (no auth), CSRF, authentication (401 unless Access proves an
 * email; the user's row is `c.get('user')`), then `/mcp` and `/api`, then the
 * tool's own routes (`/api` belongs to the kit). Fails closed: with the Access keys unreachable, requests get 503.
 */
export function createApp(options: KitOptions): Kit {
  const config = options.config ?? configFromEnv(options.env ?? process.env);
  const db = openToolDb(options.dbPath ?? `${config.dataDir}/${options.name}.sqlite`, options.migrations);
  initErrorReporting(config.sentryDsn, options.name);
  const run = createRunner(db);
  const fileFeedback = createFeedbackFiler(
    options.name,
    { githubToken: config.feedbackGithubToken, fetch: options.feedbackFetch },
    options.feedback === false ? {} : options.feedback,
  );
  const own = options.actions ?? [];
  if (options.feedback !== false && own.some((a) => a.name === FEEDBACK_ACTION)) {
    throw new Error(`The kit provides ${FEEDBACK_ACTION}; pass feedback: false to define your own`);
  }
  const actions = options.feedback === false ? own : [...own, feedbackAction(fileFeedback)];
  const mcp = createMcp(options.name, actions, run, options.mcpTools, options.instructions);

  const app = new Hono<KitEnv>();

  app.use(
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", ...(options.csp?.styleSrc ?? [])],
        imgSrc: ["'self'", 'data:', ...(options.csp?.imgSrc ?? [])],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
      xFrameOptions: 'DENY',
      referrerPolicy: 'same-origin',
      crossOriginResourcePolicy: 'same-origin',
    }),
  );
  app.use(async (c, next) => {
    await next();
    if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'private, no-store');
  });

  app.onError(onError);

  app.get('/healthz', (c) => c.json({ ok: true }));
  app.get('/_ui/:file', (c) => {
    const asset = ASSETS[c.req.param('file')];
    if (!asset) return c.notFound();
    return new Response(Bun.file(asset.path), {
      headers: {
        'Content-Type': asset.type,
        'Cache-Control': asset.version ? 'public, max-age=31536000, immutable' : 'public, max-age=2592000',
      },
    });
  });

  mountPwa(app, { name: options.name, title: options.title ?? options.name });

  app.use(csrf({ rawBodyPaths: options.rawBodyPaths }));
  app.use(requireUser(createAuthenticator(config.auth, options.keys, options.extraAudiences), db.users));
  app.all(MCP_PATH, (c) => mcp.fetch(c.req.raw, { authInfo: authInfoFor(c.get('user'), c.req.header(ACCESS_JWT_HEADER)) }));
  app.route(API_PATH, createApi(options.name, actions, run));

  const internal = createInternalApi(options.name, actions, run, db.users, config.internalSecret);
  internal.onError(onError);
  const callTool = createToolCaller({
    from: options.name,
    secret: config.internalSecret,
    urlTemplate: config.internalUrlTemplate ?? `http://cbxm-tools-{slug}:${DEFAULT_INTERNAL_PORT}`,
    fetch: options.internalFetch,
  });

  return {
    app,
    run,
    internal,
    callTool,
    fileFeedback,
    system: { users: () => db.users.all(), db: (user) => db.forUser(user) },
    close: () => {
      void mcp.close();
      db.close();
    },
  };
}

function onError(err: Error, c: Context<KitEnv>): Response {
  if (err instanceof AccessKeysUnavailableError) {
    console.error(`[auth] ${err.message}`);
    return c.json({ error: 'auth_unavailable' }, 503);
  }
  if (err instanceof ActionError) return c.json({ error: err.message }, err.status);
  if (err instanceof ZodError) return c.json({ error: 'invalid_input', issues: err.issues }, 400);
  if (err instanceof HTTPException) return err.getResponse();
  console.error(`[http] ${c.req.method} ${c.req.path}:`, err);
  reportError(err);
  return c.text('Internal Server Error', 500);
}
