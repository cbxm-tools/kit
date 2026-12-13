import { beforeAll, describe, expect, test } from 'bun:test';
import { fileURLToPath } from 'node:url';
import { createApp, defineAction, z, type Kit } from '../src/index.ts';
import { createTestAccess, TEST_AUD, testConfig, type TestAccess } from '../src/testing.ts';

const migrations = fileURLToPath(new URL('./migrations', import.meta.url));

const addItem = defineAction({
  name: 'add_item',
  title: 'Add item',
  description: 'Adds an item.',
  input: z.object({ name: z.string().min(1) }),
  handler: ({ db }, { name }) => ({ id: db.insert('items', { name }) }),
});
const listItems = defineAction({
  name: 'list_items',
  title: 'List items',
  description: 'Lists items.',
  input: z.object({}),
  readOnly: true,
  handler: ({ db }) => db.list<{ name: string }>('items', { columns: ['name'] }).map((r) => r.name),
});

const whoami = defineAction({
  name: 'whoami',
  title: 'Who am I',
  description: 'Says whether the caller is a service token.',
  input: z.object({}),
  readOnly: true,
  handler: ({ user }) => ({ service: user.service === true }),
});

let access: TestAccess;
let kit: Kit;

beforeAll(async () => {
  access = await createTestAccess();
  const config = { ...testConfig, auth: { ...testConfig.auth, serviceTokens: { 'cbxm-app.access': 'caden@x.com' } } } as typeof testConfig;
  kit = createApp({ name: 'test', migrations, actions: [addItem, listItems, whoami], config, keys: access.keys, dbPath: ':memory:' });
});

const json = { 'Content-Type': 'application/json' };

function api(path: string, headers: Record<string, string>, body?: unknown) {
  return kit.app.request(path, { method: 'POST', headers: { ...headers, ...json }, body: body === undefined ? undefined : JSON.stringify(body) });
}
const user = async (email: string) => access.headers(email);
const service = async (clientId: string) => ({ 'Cf-Access-Jwt-Assertion': await access.serviceToken(clientId) });

describe('/api', () => {
  test('a non-browser client runs actions as its user, and users are isolated', async () => {
    const a = await user('a@x.com');
    const b = await user('b@x.com');
    expect((await api('/api/add_item', a, { name: 'a-secret' })).status).toBe(200);
    expect(await (await api('/api/list_items', a)).json()).toEqual(['a-secret']);
    expect(await (await api('/api/list_items', b, {})).json()).toEqual([]);
  });

  test('input is validated and unknown actions are 404', async () => {
    const a = await user('a@x.com');
    expect((await api('/api/add_item', a, { name: '' })).status).toBe(400);
    expect((await api('/api/add_item', a, {})).status).toBe(400);
    expect((await kit.app.request('/api/add_item', { method: 'POST', headers: { ...a, ...json }, body: '{nope' })).status).toBe(400);
    expect((await api('/api/nope', a, {})).status).toBe(404);
  });

  test('requires a valid token', async () => {
    expect((await api('/api/list_items', {})).status).toBe(401);
    const other = { 'Cf-Access-Jwt-Assertion': await access.token('a@x.com', { aud: `${TEST_AUD}-other` }) };
    expect((await api('/api/list_items', other)).status).toBe(401);
    expect((await kit.app.request('/api')).status).toBe(401);
  });

  test('GET /api lists the actions with JSON schemas', async () => {
    const res = await kit.app.request('/api', { headers: await user('a@x.com') });
    const body = await res.json();
    expect(body.tool).toBe('test');
    const add = body.actions.find((a: { name: string }) => a.name === 'add_item');
    expect(add.input.properties.name.type).toBe('string');
    expect(add.input.required).toEqual(['name']);
  });

  test.each(['cross-site', 'same-site'])('a browser request from Sec-Fetch-Site %s is refused', async (site) => {
    const h = await access.headers('a@x.com', { 'Sec-Fetch-Site': site });
    expect((await api('/api/add_item', h, { name: 'x' })).status).toBe(403);
    expect(await (await api('/api/list_items', await user('a@x.com'))).json()).not.toContain('x');
  });

  test('a same-origin browser request is accepted', async () => {
    const h = await access.headers('a@x.com', { 'Sec-Fetch-Site': 'same-origin' });
    expect((await api('/api/list_items', h)).status).toBe(200);
  });

  test('a body that is not JSON is refused', async () => {
    const res = await kit.app.request('/api/add_item', {
      method: 'POST',
      headers: { ...(await user('a@x.com')), 'Content-Type': 'text/plain' },
      body: '{"name":"x"}',
    });
    expect(res.status).toBe(415);
    const form = await kit.app.request('/api/add_item', {
      method: 'POST',
      headers: { ...(await user('a@x.com')), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'name=x',
    });
    expect(form.status).toBe(415);
  });
});

describe('machine paths require a JSON content type on POST, even with no body', () => {
  test.each(['/api/list_items', '/mcp'])('%s', async (path) => {
    const res = await kit.app.request(path, { method: 'POST', headers: await user('a@x.com') });
    expect(res.status).toBe(415);
    const ok = await kit.app.request('/api/list_items', { method: 'POST', headers: { ...(await user('a@x.com')), ...json } });
    expect(ok.status).toBe(200);
  });
});

describe('service tokens', () => {
  test('a mapped token acts as its user: same rows as that user in the browser, none of anyone else’s', async () => {
    const caden = await user('caden@x.com');
    const svc = await service('cbxm-app.access');
    await api('/api/add_item', caden, { name: 'caden-item' });
    await api('/api/add_item', await user('b@x.com'), { name: 'b-secret' });

    expect(await (await api('/api/list_items', svc)).json()).toEqual(['caden-item']);
    await api('/api/add_item', svc, { name: 'via-service' });
    expect(await (await api('/api/list_items', caden)).json()).toContain('via-service');
    expect(await (await api('/api/list_items', await user('b@x.com'))).json()).not.toContain('via-service');
  });

  test('actions can tell a service token from the login of the user it acts as', async () => {
    expect(await (await api('/api/whoami', await service('cbxm-app.access'))).json()).toEqual({ service: true });
    expect(await (await api('/api/whoami', await user('caden@x.com'))).json()).toEqual({ service: false });
  });

  test('an unmapped token is refused', async () => {
    const res = await api('/api/list_items', await service('someone-else.access'));
    expect(res.status).toBe(401);
  });

  test('a token that names a mapping key it does not own is refused', async () => {
    expect((await api('/api/list_items', await service('__proto__'))).status).toBe(401);
    expect((await api('/api/list_items', await service('constructor'))).status).toBe(401);
  });
});

describe('submit_feedback', () => {
  test('every tool serves it, and it opens an issue in the tool repo as the caller, without pinging anyone', async () => {
    const sent: { url: string; body: { title: string; body: string; labels: string[] }; auth: string }[] = [];
    const fb = createApp({
      name: 'fbtest',
      migrations,
      actions: [listItems],
      config: { ...testConfig, feedbackGithubToken: 'ghp_test' },
      keys: access.keys,
      dbPath: ':memory:',
      feedbackFetch: (url, init) => {
        sent.push({ url, body: JSON.parse(init.body as string), auth: new Headers(init.headers).get('Authorization')! });
        return Response.json({ html_url: 'https://github.com/cbxm-tools/fbtest/issues/7', number: 7 }, { status: 201 });
      },
    });
    const h = await user('a@x.com');
    const list = await (await fb.app.request('/api', { headers: h })).json();
    expect(list.actions.map((a: { name: string }) => a.name)).toContain('submit_feedback');

    const res = await fb.app.request('/api/submit_feedback', {
      method: 'POST',
      headers: { ...h, ...json },
      body: JSON.stringify({ kind: 'bug', summary: 'log failed @someone fixes #3', tool: 'list_items', arguments: { x: 1 }, error: 'boom ``` end' }),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ filed: 'github', url: 'https://github.com/cbxm-tools/fbtest/issues/7' });
    expect(sent[0]!.url).toBe('https://api.github.com/repos/cbxm-tools/fbtest/issues');
    expect(sent[0]!.auth).toBe('Bearer ghp_test');
    expect(sent[0]!.body.labels).toContain('bug');
    expect(sent[0]!.body.body).toContain('a@x.com');
    expect(sent[0]!.body.title).not.toContain('@someone');
    expect(sent[0]!.body.body).not.toContain('#3');
    expect(sent[0]!.body.body).toContain('````\nboom ``` end\n````');
    fb.close();
  });

  test('a report that would exceed GitHub\'s issue limit is still filed as an issue', async () => {
    let body = '';
    const fb = createApp({
      name: 'fbtest',
      migrations,
      actions: [listItems],
      config: { ...testConfig, feedbackGithubToken: 'ghp_test' },
      keys: access.keys,
      dbPath: ':memory:',
      feedbackFetch: (_url, init) => {
        body = JSON.parse(init.body as string).body;
        return Response.json({ html_url: 'https://github.com/cbxm-tools/fbtest/issues/8', number: 8 }, { status: 201 });
      },
    });
    let deep: Record<string, unknown> = {};
    for (let i = 0; i < 2000; i++) deep = { a: deep };
    const res = await fb.app.request('/api/submit_feedback', {
      method: 'POST',
      headers: { ...(await user('a@x.com')), ...json },
      body: JSON.stringify({ kind: 'bug', summary: 'big', details: 'd'.repeat(8000), error: 'e'.repeat(8000), arguments: deep }),
    });
    expect(await res.json()).toMatchObject({ filed: 'github' });
    expect(body.length).toBeLessThanOrEqual(65_536);
    fb.close();
  });

  test('a repository without the feedback labels gets them created, and the issue is still filed', async () => {
    const existing = new Set<string>();
    const calls: string[] = [];
    const fb = createApp({
      name: 'fbtest',
      migrations,
      actions: [listItems],
      config: { ...testConfig, feedbackGithubToken: 'ghp_test' },
      keys: access.keys,
      dbPath: ':memory:',
      feedbackFetch: (url, init) => {
        const payload = JSON.parse(init.body as string);
        calls.push(url.split('/').pop()!);
        if (url.endsWith('/labels')) {
          existing.add(payload.name);
          return Response.json({}, { status: 201 });
        }
        if ((payload.labels ?? []).some((l: string) => !existing.has(l))) {
          return Response.json({ message: 'Validation Failed', errors: [{ value: 'feedback', resource: 'Label', field: 'name', code: 'invalid' }] }, { status: 422 });
        }
        return Response.json({ html_url: 'https://github.com/cbxm-tools/fbtest/issues/9', number: 9 }, { status: 201 });
      },
    });
    const res = await fb.app.request('/api/submit_feedback', {
      method: 'POST',
      headers: { ...(await user('a@x.com')), ...json },
      body: JSON.stringify({ kind: 'missing_capability', summary: 'wanted a thing' }),
    });
    expect(await res.json()).toMatchObject({ filed: 'github', url: 'https://github.com/cbxm-tools/fbtest/issues/9' });
    expect([...existing].sort()).toEqual(['enhancement', 'feedback']);
    expect(calls).toEqual(['issues', 'labels', 'labels', 'issues']);
    fb.close();
  });

  test('a tool that defines its own must opt out of the kit one', () => {
    const own = defineAction({ name: 'submit_feedback', title: 'x', description: 'x', input: z.object({}), handler: () => null });
    expect(() => createApp({ name: 'dup', migrations, actions: [own], config: testConfig, keys: access.keys, dbPath: ':memory:' })).toThrow();
    createApp({ name: 'dup', migrations, actions: [own], feedback: false, config: testConfig, keys: access.keys, dbPath: ':memory:' }).close();
  });
});
