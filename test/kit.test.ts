import { beforeAll, describe, expect, test } from 'bun:test';
import { fileURLToPath } from 'node:url';
import { generateKeyPair } from 'jose';
import { configFromEnv } from '../src/config.ts';
import { authConfigFromEnv, createApp, defineAction, imageContent, z, type Kit } from '../src/index.ts';
import { createTestAccess, INTERNAL_ASSERTION_HEADER, mcpRequest, signInternalAssertion, testConfig, TEST_AUD, TEST_INTERNAL_SECRET, type TestAccess } from '../src/testing.ts';

const migrations = fileURLToPath(new URL('./migrations', import.meta.url));

const whoami = defineAction({
  name: 'whoami',
  title: 'Who am I',
  description: 'Echoes the calling user.',
  input: z.object({ note: z.string().optional() }),
  readOnly: true,
  handler: ({ user }, { note }) => ({ email: user.email, note }),
});

let access: TestAccess;
let kit: Kit;

beforeAll(async () => {
  access = await createTestAccess();
  kit = createApp({ name: 'test', migrations, actions: [whoami], config: testConfig, keys: access.keys, dbPath: ':memory:' });
  kit.app.get('/whoami', (c) => c.json(c.get('user')));
  kit.app.post('/things', async (c) => c.json({ ok: true, body: await c.req.json() }));
  kit.app.post('/form', (c) => c.json({ ok: true }));
});

const get = (path: string, headers: Record<string, string> = {}) => kit.app.request(path, { headers });

describe('authentication fails closed', () => {
  test('no token', async () => {
    expect((await get('/whoami')).status).toBe(401);
  });

  test('garbage token', async () => {
    expect((await get('/whoami', { 'Cf-Access-Jwt-Assertion': 'not.a.jwt' })).status).toBe(401);
  });

  test('wrong audience', async () => {
    const token = await access.token('a@x.com', { aud: 'some-other-app' });
    expect((await get('/whoami', { 'Cf-Access-Jwt-Assertion': token })).status).toBe(401);
  });

  test('wrong issuer', async () => {
    const token = await access.token('a@x.com', { iss: 'https://evil.cloudflareaccess.com' });
    expect((await get('/whoami', { 'Cf-Access-Jwt-Assertion': token })).status).toBe(401);
  });

  test('expired token', async () => {
    const token = await access.token('a@x.com', { exp: Math.floor(Date.now() / 1000) - 60 });
    expect((await get('/whoami', { 'Cf-Access-Jwt-Assertion': token })).status).toBe(401);
  });

  test('signed by a key the team does not publish', async () => {
    const { privateKey } = await generateKeyPair('RS256');
    const token = await access.token('a@x.com', { key: privateKey });
    expect((await get('/whoami', { 'Cf-Access-Jwt-Assertion': token })).status).toBe(401);
  });

  test('a token that is not an application token', async () => {
    const token = await access.token('a@x.com', { type: 'org' });
    expect((await get('/whoami', { 'Cf-Access-Jwt-Assertion': token })).status).toBe(401);
  });

  test('valid token yields a user row, stable across requests', async () => {
    const headers = await access.headers('Alice@X.com');
    const first = await (await get('/whoami', headers)).json();
    const again = await (await get('/whoami', headers)).json();
    const other = await (await get('/whoami', await access.headers('bob@x.com'))).json();
    expect(first.email).toBe('alice@x.com');
    expect(again.id).toBe(first.id);
    expect(other.id).not.toBe(first.id);
  });

  test('/healthz needs no token', async () => {
    expect((await get('/healthz')).status).toBe(200);
  });

  test('refuses to start without AUTH_MODE', () => {
    expect(() => authConfigFromEnv({})).toThrow(/AUTH_MODE/);
    expect(() => authConfigFromEnv({ AUTH_MODE: 'access' })).toThrow(/CF_ACCESS_AUD/);
  });

  test('dev mode is refused when NODE_ENV=production', () => {
    expect(() => authConfigFromEnv({ AUTH_MODE: 'dev', NODE_ENV: 'production' })).toThrow(/production/);
    expect(authConfigFromEnv({ AUTH_MODE: 'dev', NODE_ENV: 'development' }).mode).toBe('dev');
  });

  test('dev mode serves a fixed user but not requests that came through Cloudflare', async () => {
    const dev = createApp({
      name: 'dev',
      migrations,
      config: { auth: authConfigFromEnv({ AUTH_MODE: 'dev' }), dataDir: ':memory:' },
      dbPath: ':memory:',
    });
    dev.app.get('/whoami', (c) => c.json(c.get('user')));
    expect((await dev.app.request('/whoami')).status).toBe(200);
    expect((await dev.app.request('/whoami', { headers: { 'Cf-Ray': 'abc' } })).status).toBe(401);
  });
});

describe('cross-site protection', () => {
  const json = { 'Content-Type': 'application/json' };

  test('same-origin JSON and form posts pass', async () => {
    const h = await access.headers('a@x.com', { 'Sec-Fetch-Site': 'same-origin' });
    const res = await kit.app.request('/things', { method: 'POST', headers: { ...h, ...json }, body: '{"a":1}' });
    expect(res.status).toBe(200);
    const form = await kit.app.request('/form', {
      method: 'POST',
      headers: { ...h, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'a=1',
    });
    expect(form.status).toBe(200);
  });

  test.each(['cross-site', 'same-site'])('Sec-Fetch-Site %s is refused even with a valid token', async (site) => {
    const h = await access.headers('a@x.com', { 'Sec-Fetch-Site': site });
    const res = await kit.app.request('/things', { method: 'POST', headers: { ...h, ...json }, body: '{}' });
    expect(res.status).toBe(403);
  });

  test('a web route does not accept a request with no Sec-Fetch-Site', async () => {
    const res = await kit.app.request('/things', { method: 'POST', headers: { ...(await access.headers('a@x.com')), ...json }, body: '{}' });
    expect(res.status).toBe(403);
  });

  test('a text/plain body is refused', async () => {
    const h = await access.headers('a@x.com', { 'Sec-Fetch-Site': 'same-origin' });
    const res = await kit.app.request('/things', { method: 'POST', headers: { ...h, 'Content-Type': 'text/plain' }, body: '{"a":1}' });
    expect(res.status).toBe(415);
  });
});

describe('/mcp', () => {
  test('a non-browser client (no Sec-Fetch-Site, JSON body, valid token) lists and calls the actions as its user', async () => {
    const h = await access.headers('claude@x.com');
    const list = await mcpRequest(kit.app, h, 'tools/list');
    expect(list.status).toBe(200);
    expect(list.result.tools.map((t: { name: string }) => t.name)).toContain('whoami');
    const call = await mcpRequest(kit.app, h, 'tools/call', { name: 'whoami', arguments: { note: 'hi' } });
    expect(JSON.parse(call.result.content[0].text)).toEqual({ email: 'claude@x.com', note: 'hi' });
  });

  test('refuses a request with no token', async () => {
    expect((await mcpRequest(kit.app, {}, 'tools/list')).status).toBe(401);
  });

  test('refuses a token for another application', async () => {
    const h = { 'Cf-Access-Jwt-Assertion': await access.token('a@x.com', { aud: `${TEST_AUD}-other` }) };
    expect((await mcpRequest(kit.app, h, 'tools/list')).status).toBe(401);
  });

  test.each(['cross-site', 'same-site'])('a browser request from Sec-Fetch-Site %s is refused', async (site) => {
    const h = await access.headers('a@x.com', { 'Sec-Fetch-Site': site });
    expect((await mcpRequest(kit.app, h, 'tools/list')).status).toBe(403);
  });

  test('a same-origin browser request with a JSON body is accepted', async () => {
    const h = await access.headers('a@x.com', { 'Sec-Fetch-Site': 'same-origin' });
    expect((await mcpRequest(kit.app, h, 'tools/list')).status).toBe(200);
  });

  test('a text/plain body is refused', async () => {
    const res = await kit.app.request('/mcp', {
      method: 'POST',
      headers: { ...(await access.headers('a@x.com')), 'Content-Type': 'text/plain', Accept: 'application/json, text/event-stream' },
      body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}',
    });
    expect(res.status).toBe(415);
  });
});

describe('a tool with its own Access applications (extraAudiences)', () => {
  let own: Kit;
  const JOIN_AUD = 'join-aud';
  const TOOL_AUD = 'tool-aud';

  beforeAll(() => {
    own = createApp({
      name: 'own',
      migrations,
      actions: [whoami],
      config: testConfig,
      keys: access.keys,
      dbPath: ':memory:',
      extraAudiences: [{ aud: TOOL_AUD }, { aud: JOIN_AUD, paths: ['/join', '/join/*'] }],
    });
    for (const path of ['/join', '/join/status', '/whoami', '/joinx', '/']) own.app.get(path, (c) => c.json(c.get('user')));
  });

  const asJoin = async (email = 'friend@x.com') => ({ 'Cf-Access-Jwt-Assertion': await access.token(email, { aud: JOIN_AUD }) });
  const status = async (path: string, headers: Record<string, string>) => (await own.app.request(path, { headers })).status;

  test('a token for the /join application works on /join and under it', async () => {
    expect(await status('/join', await asJoin())).toBe(200);
    expect(await status('/join/status', await asJoin())).toBe(200);
  });

  test('a token for the /join application reaches nothing else, however the path is spelled', async () => {
    const h = await asJoin();
    for (const path of ['/', '/whoami', '/joinx', '/join/../whoami', '/join/%2e%2e/whoami', '/JOIN', '/api', '/api/whoami']) {
      expect([path, await status(path, h)]).toEqual([path, 401]);
    }
    const api = await own.app.request('/api/whoami', { method: 'POST', headers: { ...h, 'Content-Type': 'application/json' }, body: '{}' });
    expect(api.status).toBe(401);
    expect((await mcpRequest(own.app, h, 'tools/list')).status).toBe(401);
    expect((await mcpRequest(own.app, h, 'tools/call', { name: 'whoami', arguments: {} })).status).toBe(401);
  });

  test('the deployment application and the tool application work everywhere', async () => {
    const deployment = await access.headers('caden@x.com');
    const tool = { 'Cf-Access-Jwt-Assertion': await access.token('caden@x.com', { aud: TOOL_AUD }) };
    for (const h of [deployment, tool]) {
      expect(await (await own.app.request('/whoami', { headers: h })).json()).toMatchObject({ email: 'caden@x.com' });
      expect((await mcpRequest(own.app, h, 'tools/call', { name: 'whoami', arguments: {} })).status).toBe(200);
    }
  });

  test('a token for an application the tool does not name is refused', async () => {
    expect(await status('/join', { 'Cf-Access-Jwt-Assertion': await access.token('a@x.com', { aud: 'other-aud' }) })).toBe(401);
  });

  test('an empty extra audience refuses to start', () => {
    expect(() =>
      createApp({ name: 'bad', migrations, config: testConfig, keys: access.keys, dbPath: ':memory:', extraAudiences: [{ aud: ' ' }] }),
    ).toThrow(/audience/);
  });
});

describe('actions that return MCP content (images)', () => {
  const PIXEL = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const snapshot = defineAction({
    name: 'snapshot',
    title: 'Snapshot',
    description: 'A picture and what it shows.',
    input: z.object({}),
    readOnly: true,
    content: true,
    handler: () => ({ content: [{ type: 'text' as const, text: '{"ok":true}' }, imageContent(PIXEL, 'image/jpeg')] }),
  });
  let pics: Kit;
  beforeAll(() => {
    pics = createApp({ name: 'pics', migrations, actions: [snapshot], config: testConfig, keys: access.keys, dbPath: ':memory:' });
  });

  test('/mcp answers with the image as image content', async () => {
    const call = await mcpRequest(pics.app, await access.headers('a@x.com'), 'tools/call', { name: 'snapshot', arguments: {} });
    expect(call.result.content).toEqual([
      { type: 'text', text: '{"ok":true}' },
      { type: 'image', data: Buffer.from(PIXEL).toString('base64'), mimeType: 'image/jpeg' },
    ]);
  });

  test('/api answers the same content as JSON and its listing says so', async () => {
    const h = { ...(await access.headers('a@x.com')), 'Content-Type': 'application/json' };
    const res = await pics.app.request('/api/snapshot', { method: 'POST', headers: h, body: '{}' });
    expect((await res.json()).content[1]).toMatchObject({ type: 'image', mimeType: 'image/jpeg' });
    const listing = await (await pics.app.request('/api', { headers: await access.headers('a@x.com') })).json();
    expect(listing.actions.find((a: { name: string }) => a.name === 'snapshot').content).toBe(true);
  });
});

describe('upload routes (rawBodyPaths)', () => {
  let up: Kit;
  beforeAll(() => {
    up = createApp({ name: 'up', migrations, config: testConfig, keys: access.keys, dbPath: ':memory:', rawBodyPaths: ['/upload'] });
    up.app.post('/upload', async (c) => c.json({ bytes: (await c.req.arrayBuffer()).byteLength }));
    up.app.post('/other', async (c) => c.json({ bytes: (await c.req.arrayBuffer()).byteLength }));
  });
  const post = async (path: string, extra: Record<string, string>) =>
    up.app.request(path, { method: 'POST', headers: { ...(await access.headers('a@x.com')), 'Content-Type': 'application/octet-stream', ...extra }, body: new Uint8Array([1, 2, 3]) });

  test('a script (no Sec-Fetch-Site) and a same-origin page can upload raw bytes', async () => {
    expect(await (await post('/upload', {})).json()).toEqual({ bytes: 3 });
    expect((await post('/upload', { 'Sec-Fetch-Site': 'same-origin' })).status).toBe(200);
  });

  test.each(['cross-site', 'same-site'])('a %s browser request is refused', async (site) => {
    expect((await post('/upload', { 'Sec-Fetch-Site': site })).status).toBe(403);
  });

  test('other web routes still refuse raw bodies', async () => {
    expect((await post('/other', { 'Sec-Fetch-Site': 'same-origin' })).status).toBe(415);
  });
});

describe('internal API: one tool calling another for a user', () => {
  const call = async (headers: Record<string, string>, target: Kit = kit) =>
    target.internal.request('/api/whoami', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: '{}' });
  const assertion = (claims: { from?: string; to?: string; email?: string } = {}, secret = TEST_INTERNAL_SECRET) =>
    signInternalAssertion(secret, { from: 'other', to: 'test', email: 'a@x.com', ...claims });

  test('an assertion signed with the shared secret and addressed to this tool runs as the named user', async () => {
    const res = await call({ [INTERNAL_ASSERTION_HEADER]: await assertion({ email: 'A@X.com' }) });
    expect(res.status).toBe(200);
    expect((await res.json()).email).toBe('a@x.com');
  });

  test('callTool reaches another tool as the user', async () => {
    const caller = createApp({
      name: 'other',
      migrations,
      config: testConfig,
      keys: access.keys,
      dbPath: ':memory:',
      internalFetch: (url, init) => kit.internal.request(new URL(url).pathname, init),
    });
    expect(await caller.callTool('test', { id: 99, email: 'b@x.com' }, 'whoami', { note: 'hi' })).toEqual({ email: 'b@x.com', note: 'hi' });
  });

  test('no assertion, or one signed with another secret, is refused', async () => {
    expect((await call({})).status).toBe(401);
    expect((await call({ [INTERNAL_ASSERTION_HEADER]: await assertion({}, 'not-the-secret-0123456789abcdefghij') })).status).toBe(401);
    expect((await call({ [INTERNAL_ASSERTION_HEADER]: 'not.a.jwt' })).status).toBe(401);
  });

  test('an assertion addressed to another tool is refused', async () => {
    expect((await call({ [INTERNAL_ASSERTION_HEADER]: await assertion({ to: 'pantry' }) })).status).toBe(401);
  });

  test('an Access token is not an internal credential', async () => {
    expect((await call(await access.headers('a@x.com'))).status).toBe(403);
    expect((await call({ Authorization: `Bearer ${await access.token('a@x.com')}` })).status).toBe(401);
  });

  test.each(['Cf-Ray', 'X-Forwarded-For', 'X-Forwarded-Host', 'Cf-Connecting-Ip'])('a request that came through a proxy (%s) is refused even with a valid assertion', async (header) => {
    expect((await call({ [INTERNAL_ASSERTION_HEADER]: await assertion(), [header]: '1' })).status).toBe(403);
  });

  test('the public app does not accept an internal assertion', async () => {
    const res = await kit.app.request('/api/whoami', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [INTERNAL_ASSERTION_HEADER]: await assertion() },
      body: '{}',
    });
    expect(res.status).toBe(401);
  });

  test('without INTERNAL_SECRET a tool accepts no internal calls', async () => {
    const closed = createApp({ name: 'test', migrations, actions: [whoami], config: { ...testConfig, internalSecret: undefined }, keys: access.keys, dbPath: ':memory:' });
    expect((await call({ [INTERNAL_ASSERTION_HEADER]: await assertion() }, closed)).status).toBe(401);
  });

  test('a short INTERNAL_SECRET is refused at start', () => {
    expect(() => configFromEnv({ AUTH_MODE: 'dev', INTERNAL_SECRET: 'short' })).toThrow(/INTERNAL_SECRET/);
  });
});
