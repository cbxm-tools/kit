import { Hono } from 'hono';
import { z } from 'zod';
import type { Action, RunAction } from './actions.ts';
import type { KitEnv } from './types.ts';

/**
 * The actions as a JSON API for non-browser clients (cbxm.app, scripts), behind
 * the same authentication, user scoping and CSRF rules as `/mcp`:
 * `GET /api` lists them with JSON Schemas, `POST /api/<action>` runs one with a
 * JSON body (none means `{}`) and answers with its result as JSON.
 */
export function createApi(tool: string, actions: readonly Action<any, any>[], run: RunAction): Hono<KitEnv> {
  const api = new Hono<KitEnv>();
  const byName = new Map(actions.map((a) => [a.name, a]));

  api.get('/', (c) =>
    c.json({
      tool,
      actions: actions.map((a) => ({
        name: a.name,
        title: a.title,
        description: a.description,
        readOnly: a.readOnly ?? false,
        destructive: a.destructive ?? false,
        content: a.content ?? false,
        input: z.toJSONSchema(a.input, { io: 'input', unrepresentable: 'any' }),
      })),
    }),
  );

  api.post('/:action', async (c) => {
    const action = byName.get(c.req.param('action'));
    if (!action) return c.json({ error: 'unknown_action' }, 404);
    const text = await c.req.text();
    let input: unknown = {};
    if (text.trim() !== '') {
      try {
        input = JSON.parse(text);
      } catch {
        return c.json({ error: 'invalid_json' }, 400);
      }
    }
    return c.json((await run(c.get('user'), action, input)) ?? null);
  });

  return api;
}
