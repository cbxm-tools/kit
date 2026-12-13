import type { MiddlewareHandler } from 'hono';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const BODY_TYPES = new Set(['application/json', 'application/x-www-form-urlencoded', 'multipart/form-data']);

export const MCP_PATH = '/mcp';
export const API_PATH = '/api';

/** Routes for non-browser clients. */
const isMachinePath = (path: string) => path === MCP_PATH || path === API_PATH || path.startsWith(`${API_PATH}/`);

/**
 * Sibling subdomains share a site, so a cookie-authed tool is reachable by
 * simple cross-origin requests from any other *.cbxm.tools page. Mutating
 * requests therefore need `Sec-Fetch-Site: same-origin` (or `none`, a direct
 * navigation), and a body must be JSON or a form: Hono parses text/plain as
 * JSON, which would otherwise let a cross-site simple request through.
 *
 * `/mcp` and `/api/*` are the routes for non-browser clients. They send no
 * `Sec-Fetch-Site`, so its absence is accepted there, and only there; any
 * browser sends the header, so a cross-site browser request is still refused.
 * Their bodies must be `application/json`.
 *
 * `rawBodyPaths` are upload routes: they also accept an
 * `application/octet-stream` body, and no `Sec-Fetch-Site` (a script). A
 * browser cannot send that content type cross-site without a CORS preflight,
 * which nothing answers.
 */
export function csrf(options: { rawBodyPaths?: readonly string[] } = {}): MiddlewareHandler {
  const raw = new Set(options.rawBodyPaths ?? []);
  return async (c, next) => {
    if (SAFE_METHODS.has(c.req.method)) return next();

    const mcp = isMachinePath(c.req.path);
    const upload = raw.has(c.req.path);
    const site = c.req.header('sec-fetch-site');
    const sameSite = site === 'same-origin' || site === 'none' || ((mcp || upload) && site === undefined);
    if (!sameSite) return c.json({ error: 'cross_site', message: 'Cross-site request refused.' }, 403);

    const type = (c.req.header('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
    const length = c.req.header('content-length');
    const hasBody = c.req.header('transfer-encoding') !== undefined || (length !== undefined && length !== '0');
    const allowed = mcp ? type === 'application/json' : BODY_TYPES.has(type) || (upload && type === 'application/octet-stream');
    // A POST to a machine path must say it is JSON even with no body: with none, a cross-site simple request has no content type to refuse.
    const needsType = mcp && c.req.method === 'POST';
    if ((needsType || type !== '' || hasBody) && !allowed) return c.json({ error: 'unsupported_media_type' }, 415);

    return next();
  };
}
