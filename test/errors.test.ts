import { afterAll, expect, test } from 'bun:test';
import { fileURLToPath } from 'node:url';
import { createApp, defineAction, z } from '../src/index.ts';
import { stopErrorReporting } from '../src/errors.ts';
import { createTestAccess, testConfig } from '../src/testing.ts';

afterAll(stopErrorReporting);

test('a reported error carries no request body, cookie, client IP or identity headers', async () => {
  const envelopes: string[] = [];
  const sentry = Bun.serve({
    port: 0,
    async fetch(req) {
      envelopes.push(await req.text());
      return new Response('{}');
    },
  });

  const boom = defineAction({
    name: 'boom',
    title: 'Boom',
    description: 'Always fails.',
    input: z.object({ note: z.string() }),
    handler: () => {
      throw new Error('boom-marker');
    },
  });
  const access = await createTestAccess();
  const kit = createApp({
    name: 'leaky',
    migrations: fileURLToPath(new URL('./migrations', import.meta.url)),
    actions: [boom],
    config: { ...testConfig, sentryDsn: `http://abc@127.0.0.1:${sentry.port}/1` },
    keys: access.keys,
    dbPath: ':memory:',
  });
  const server = Bun.serve({ port: 0, fetch: kit.app.fetch });

  const res = await fetch(`http://127.0.0.1:${server.port}/api/boom?q=secret-query`, {
    method: 'POST',
    headers: {
      ...(await access.headers('a@x.com')),
      'Content-Type': 'application/json',
      'Cf-Connecting-IP': '203.0.113.7',
      'X-Forwarded-For': '203.0.113.8',
      Cookie: 'CF_Authorization=secret-cookie',
    },
    body: JSON.stringify({ note: 'my private note' }),
  });
  expect(res.status).toBe(500);
  await stopErrorReporting();
  server.stop(true);
  sentry.stop(true);

  const sent = envelopes.join('\n');
  expect(sent).toContain('boom-marker');
  for (const secret of ['my private note', '203.0.113.7', '203.0.113.8', 'secret-cookie', 'secret-query', 'a@x.com', 'cf-access-jwt-assertion']) {
    expect(sent.toLowerCase()).not.toContain(secret.toLowerCase());
  }
}, 20_000); // cold Sentry init, key generation and a 2s flush add up to more than the 5s default on a busy host
