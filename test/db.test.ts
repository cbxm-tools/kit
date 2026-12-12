import { describe, expect, test } from 'bun:test';
import { fileURLToPath } from 'node:url';
import { openToolDb } from '../src/db.ts';

const dir = (name: string) => fileURLToPath(new URL(`./${name}`, import.meta.url));

function setup() {
  const db = openToolDb(':memory:', dir('migrations'));
  const a = db.forUser(db.users.upsert({ email: 'a@x.com', sub: null }));
  const b = db.forUser(db.users.upsert({ email: 'b@x.com', sub: null }));
  const itemId = a.insert('items', { name: 'a-secret' });
  return { db, a, b, itemId };
}

const names = (rows: { name: string }[]) => rows.map((r) => r.name);

describe('one user cannot touch another user rows', () => {
  test('taking over a row by rewriting user_id is refused', () => {
    const { a, b, itemId } = setup();
    expect(() => b.raw.run('UPDATE items SET name = $name, user_id = $user WHERE id = $id', { id: itemId, name: 'pwned' })).toThrow();
    expect(names(a.list('items'))).toEqual(['a-secret']);
    expect(b.list('items')).toEqual([]);
  });

  test('raw SQL that forgets the user filter cannot write another user row', () => {
    const { a, b, itemId } = setup();
    expect(() => b.raw.run('UPDATE items SET name = $name WHERE id = $id OR user_id = $user', { id: itemId, name: 'pwned' })).toThrow(/current user/);
    expect(() => b.raw.run('DELETE FROM items WHERE id = $id OR user_id = $user', { id: itemId })).toThrow(/current user/);
    expect(names(a.list('items'))).toEqual(['a-secret']);
  });

  test.each([
    ['REPLACE INTO', 'REPLACE INTO items (id, user_id, name) VALUES ($id, $user, $name)'],
    ['INSERT OR REPLACE with a column list', 'INSERT OR REPLACE INTO items (id, user_id, name) VALUES ($id, $user, $name)'],
    ['INSERT OR REPLACE without a column list', 'INSERT OR REPLACE INTO items VALUES ($id, $user, $name)'],
  ])('%s cannot replace another user row', (_label, sql) => {
    const { a, b, itemId } = setup();
    expect(() => b.raw.run(sql, { id: itemId, name: 'pwned' })).toThrow(/current user/);
    expect(names(a.list('items'))).toEqual(['a-secret']);
    expect(b.list('items')).toEqual([]);
  });

  test('a column unique across users with ON CONFLICT REPLACE cannot delete another user row through insert', () => {
    const { a, b } = setup();
    a.insert('slots', { name: 'taken' });
    expect(() => b.insert('slots', { name: 'taken' })).toThrow(/current user/);
    expect(a.list('slots').length).toBe(1);
    expect(b.list('slots')).toEqual([]);
  });

  test('a user can still replace their own rows', () => {
    const { a, itemId } = setup();
    a.raw.run('REPLACE INTO items (id, user_id, name) VALUES ($id, $user, $name)', { id: itemId, name: 'mine' });
    expect(names(a.list('items'))).toEqual(['mine']);
    a.insert('slots', { name: 's' });
    a.insert('slots', { name: 's' });
    expect(a.list('slots').length).toBe(1);
  });

  test('user-scoped raw updates and per-user upserts work with other users present', () => {
    const { a, b, itemId } = setup();
    const bItem = b.insert('items', { name: 'b-item' });
    expect(a.raw.run("UPDATE items SET name = name || $suffix WHERE id = $id AND user_id = $user", { id: itemId, suffix: '!' }).changes).toBe(1);
    expect(b.raw.run('UPDATE items SET name = name || $suffix WHERE id = $id AND user_id = $user', { id: itemId, suffix: '?' }).changes).toBe(0);
    expect(names(a.list('items'))).toEqual(['a-secret!']);
    expect(names(b.list('items'))).toEqual(['b-item']);

    const upsert = 'INSERT INTO prefs (user_id, k, v) VALUES ($user, $k, $v) ON CONFLICT (user_id, k) DO UPDATE SET v = excluded.v';
    a.raw.run(upsert, { k: 'theme', v: 'dark' });
    b.raw.run(upsert, { k: 'theme', v: 'light' });
    a.raw.run(upsert, { k: 'theme', v: 'dark2' });
    expect(a.list<{ v: string }>('prefs').map((p) => p.v)).toEqual(['dark2']);
    expect(b.list<{ v: string }>('prefs').map((p) => p.v)).toEqual(['light']);
    expect(b.raw.get<{ n: string }>("SELECT 'set user_id' AS n FROM items WHERE id = $id AND user_id = $user", { id: bItem })?.n).toBe('set user_id');
  });

  test('helpers see and change only the caller rows', () => {
    const { a, b, itemId } = setup();
    expect(b.get('items', itemId)).toBeNull();
    expect(b.update('items', itemId, { name: 'pwned' })).toBe(false);
    expect(b.remove('items', itemId)).toBe(false);
    expect(a.get<{ name: string }>('items', itemId)?.name).toBe('a-secret');
    expect(a.update('items', itemId, { name: 'renamed' })).toBe(true);
    expect(names(a.list('items', { where: { name: 'renamed' } }))).toEqual(['renamed']);
    expect(b.list('items', { where: { name: 'renamed' } })).toEqual([]);
    expect(a.remove('items', itemId)).toBe(true);
  });

  test('helpers do not let the caller set or filter on user_id', () => {
    const { a, b } = setup();
    expect(() => a.insert('items', { name: 'x', user_id: 2 })).toThrow(/user_id/);
    expect(() => a.update('items', 1, { user_id: 2 })).toThrow(/user_id/);
    expect(() => a.list('items', { where: { user_id: 1 } })).toThrow(/user_id/);
    expect(() => a.list('items', { limit: 0 })).toThrow(/limit/);
    expect(() => a.list('items', { limit: 1.5 })).toThrow(/limit/);
    expect(() => b.list('_migrations')).toThrow(/reserved/);
    expect(() => b.raw.all('SELECT * FROM _migrations WHERE $user')).toThrow(/internals/);
  });

  test('identifiers and ordering are validated, not interpolated', () => {
    const { a } = setup();
    expect(() => a.list('items; DROP TABLE items')).toThrow(/identifier/);
    expect(() => a.list('items', { orderBy: 'id; DROP TABLE items' })).toThrow(/orderBy/);
    expect(() => a.list('items', { columns: ['name FROM users --'] })).toThrow(/identifier/);
  });

  test('a child row cannot reference another user parent', () => {
    const { a, b, itemId } = setup();
    expect(() => b.insert('item_tags', { item_id: itemId, tag: 'sneaky' })).toThrow(/FOREIGN KEY/);
    expect(a.insert('item_tags', { item_id: itemId, tag: 'fine' })).toBeGreaterThan(0);
  });
});

describe('startup refuses a schema that is not per-user', () => {
  test('table named with a leading underscore', () => {
    expect(() => openToolDb(':memory:', dir('migrations-underscore'))).toThrow(/reserved/);
  });

  test('table without user_id', () => {
    expect(() => openToolDb(':memory:', dir('migrations-no-user'))).toThrow(/no user_id column/);
  });

  test('foreign key between tool tables that leaves out user_id', () => {
    expect(() => openToolDb(':memory:', dir('migrations-bad-fk'))).toThrow(/without user_id/);
  });
});
