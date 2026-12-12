import { defineAction, z, type Summary } from '@cbxm-tools/kit';

export interface Item {
  id: number;
  title: string;
  created_at: string;
}

// Actions are the tool's whole behaviour. The web routes and the MCP tools at /mcp both run them.
// `db` is scoped to the calling user: get/list/insert/update/remove add the user filter themselves.
export const listItems = defineAction({
  name: 'list_items',
  title: 'List items',
  description: 'List your items, newest first.',
  input: z.object({}),
  readOnly: true,
  handler: ({ db }) => db.list<Item>('items', { columns: ['id', 'title', 'created_at'], orderBy: 'id DESC' }),
});

export const addItem = defineAction({
  name: 'add_item',
  title: 'Add item',
  description: 'Add an item.',
  input: z.object({ title: z.string().trim().min(1).max(200).describe('What the item is') }),
  handler: ({ db }, { title }) => ({ id: db.insert('items', { title }) }),
});

// Optional. An action named `summary` is shown on this tool's card in the launcher and read by cbxm.app.
export const summary = defineAction({
  name: 'summary',
  title: 'Summary',
  description: 'A one-line status for the launcher card.',
  input: z.object({}),
  readOnly: true,
  handler: ({ db }): Summary => {
    const { n } = db.raw.get<{ n: number }>('SELECT count(*) AS n FROM items WHERE user_id = $user')!;
    return { title: '__TITLE__', value: String(n), detail: n === 1 ? 'item' : 'items', status: 'ok' };
  },
});

export const actions = [listItems, addItem, summary];
