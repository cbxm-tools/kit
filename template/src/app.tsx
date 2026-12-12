import { fileURLToPath } from 'node:url';
import { createApp, type KitOptions } from '@cbxm-tools/kit';
import { Button, EmptyState, Input, List, ListRow, PageHead, Shell } from '@cbxm-tools/kit/ui';
import { actions, addItem, listItems } from './actions.ts';

export function createTool(options: Partial<KitOptions> = {}) {
  const kit = createApp({
    name: '__NAME__',
    title: '__TITLE__',
    migrations: fileURLToPath(new URL('../migrations', import.meta.url)),
    actions,
    ...options,
  });
  const { app, run } = kit;

  app.get('/', async (c) => {
    const user = c.get('user');
    const items = await run(user, listItems, {});
    return c.html(
      <Shell title="__TITLE__" tool="__NAME__" user={user}>
        <PageHead title="__TITLE__" />
        <form method="post" action="/items" class="inline-form">
          <Input name="title" placeholder="Add an item" required autofocus autocomplete="off" />
          <Button type="submit" variant="primary">
            Add
          </Button>
        </form>
        {items.length === 0 ? (
          <EmptyState title="Nothing yet">Add the first item above.</EmptyState>
        ) : (
          <List>
            {items.map((i) => (
              <ListRow title={i.title} meta={i.created_at} />
            ))}
          </List>
        )}
      </Shell>,
    );
  });

  app.post('/items', async (c) => {
    const form = await c.req.parseBody();
    await run(c.get('user'), addItem, { title: form.title });
    return c.redirect('/', 303);
  });

  return kit;
}
