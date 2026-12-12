import { Database } from 'bun:sqlite';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Identity } from './auth.ts';
import type { User } from './types.ts';

const KIT_MIGRATIONS = [
  {
    name: '_kit-001-users',
    sql: `CREATE TABLE users (
      id INTEGER PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      sub TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
  },
];

const IDENT = /^[a-z_][a-z0-9_]*$/;
const ORDER_BY = /^[a-z_][a-z0-9_]*(\s+(asc|desc))?(\s*,\s*[a-z_][a-z0-9_]*(\s+(asc|desc))?)*$/i;
/** Names the helpers bind themselves; a caller supplying them would collide with or override the user scope. */
const RESERVED_COLUMNS = new Set(['user', 'user_id']);

export type Params = Record<string, string | number | bigint | boolean | null | Uint8Array>;

export interface ListOptions {
  /** Columns to return; all when omitted. */
  columns?: string[];
  /** Equality filters, ANDed. `null` matches NULL. */
  where?: Params;
  /** `col`, `col desc`, or a comma-separated list of those. */
  orderBy?: string;
  limit?: number;
}

/**
 * A user's view of the tool's tables. Isolation has two layers:
 *
 * - `get`, `list`, `insert`, `update` and `remove` build the `user_id = $user`
 *   predicate themselves and take no `user_id` from the caller.
 * - Whatever SQL runs, temp triggers installed by `openToolDb` abort any
 *   INSERT, UPDATE or DELETE on a tool table whose row's `user_id` is not the
 *   user of the call, and any UPDATE that changes `user_id`.
 *
 * Reads are the gap: the triggers do not cover SELECT, so `raw.all`/`raw.get`
 * are only as isolated as the SQL they are given. Use the helpers.
 */
export class UserDb {
  /**
   * Escape hatch for SQL the helpers cannot express (joins, aggregates,
   * `n = n + 1`, upserts). `$user` is bound to the user's id and the SQL must
   * mention it. Writes are still checked by the triggers, but nothing checks
   * that reads are filtered by `user_id = $user`: that is the caller's job.
   * Child tables must reference their parent with a composite
   * `(parent_id, user_id)` foreign key so a join cannot cross users.
   */
  readonly raw = {
    all: <T>(sql: string, params: Params = {}): T[] => this.as(() => this.db.query<unknown, [Params]>(this.rawSql(sql)).all(this.bind(params)) as T[]),
    get: <T>(sql: string, params: Params = {}): T | null =>
      this.as(() => (this.db.query<unknown, [Params]>(this.rawSql(sql)).get(this.bind(params)) as T | null) ?? null),
    run: (sql: string, params: Params = {}): { changes: number; lastInsertRowid: number | bigint } =>
      this.as(() => this.db.query<unknown, [Params]>(this.rawSql(sql)).run(this.bind(params))),
  };

  constructor(
    private readonly db: Database,
    readonly userId: number,
  ) {}

  get<T>(table: string, id: number, columns?: string[]): T | null {
    return this.as(
      () =>
        (this.db
          .query<unknown, [Params]>(`SELECT ${select(columns)} FROM ${tableName(table)} WHERE id = $id AND user_id = $user`)
          .get(this.bind({ id })) as T | null) ?? null,
    );
  }

  list<T>(table: string, options: ListOptions = {}): T[] {
    const { columns, where = {}, orderBy, limit } = options;
    const keys = Object.keys(where).map(column);
    const conditions = ['user_id = $user', ...keys.map((k) => (where[k] === null ? `${k} IS NULL` : `${k} = $${k}`))];
    const params = Object.fromEntries(Object.entries(where).filter(([, v]) => v !== null)) as Params;
    let sql = `SELECT ${select(columns)} FROM ${tableName(table)} WHERE ${conditions.join(' AND ')}`;
    if (orderBy !== undefined) {
      if (!ORDER_BY.test(orderBy)) throw new Error(`invalid orderBy: ${orderBy}`);
      sql += ` ORDER BY ${orderBy}`;
    }
    if (limit !== undefined) {
      if (!Number.isInteger(limit) || limit < 1) throw new Error(`limit must be a positive integer: ${limit}`);
      sql += ` LIMIT ${limit}`;
    }
    return this.as(() => this.db.query<unknown, [Params]>(sql).all(this.bind(params)) as T[]);
  }

  /** Inserts a row owned by the user and returns its id. `row` cannot set `user_id`. */
  insert(table: string, row: Params): number {
    const cols = Object.keys(row).map(column);
    const sql = `INSERT INTO ${tableName(table)} (user_id${cols.map((c) => `, ${c}`).join('')}) VALUES ($user${cols.map((c) => `, $${c}`).join('')})`;
    return this.as(() => Number(this.db.query<unknown, [Params]>(sql).run(this.bind(row)).lastInsertRowid));
  }

  /** Updates the user's row with this id; false when they have none. `patch` cannot set `user_id`. */
  update(table: string, id: number, patch: Params): boolean {
    const cols = Object.keys(patch).map(column);
    if (cols.length === 0) throw new Error('update needs at least one column');
    const sql = `UPDATE ${tableName(table)} SET ${cols.map((c) => `${c} = $${c}`).join(', ')} WHERE id = $id AND user_id = $user`;
    return this.as(() => this.db.query<unknown, [Params]>(sql).run(this.bind({ ...patch, id })).changes > 0);
  }

  /** Deletes the user's row with this id; false when they have none. */
  remove(table: string, id: number): boolean {
    const sql = `DELETE FROM ${tableName(table)} WHERE id = $id AND user_id = $user`;
    return this.as(() => this.db.query<unknown, [Params]>(sql).run(this.bind({ id })).changes > 0);
  }

  private rawSql(sql: string): string {
    if (!/\$user\b/.test(sql)) throw new Error('raw query must mention $user');
    if (/\b_(kit_|migrations\b)/i.test(sql)) throw new Error('raw query may not touch kit internals');
    return sql;
  }

  private bind(params: Params): Params {
    return { ...params, user: this.userId };
  }

  /** Runs `fn` with the user as the trigger context, clearing it after so a stray write elsewhere fails closed. */
  private as<R>(fn: () => R): R {
    this.db.query('UPDATE temp._kit_ctx SET user_id = $user').run({ user: this.userId });
    try {
      return fn();
    } finally {
      this.db.query('UPDATE temp._kit_ctx SET user_id = NULL').run();
    }
  }
}

function ident(name: string): string {
  if (!IDENT.test(name)) throw new Error(`invalid identifier: ${name}`);
  return name;
}

/** Tables starting with `_` are the kit's (`_migrations`); the helpers never touch them. */
function tableName(name: string): string {
  if (ident(name).startsWith('_')) throw new Error(`table names starting with _ are reserved: ${name}`);
  return name;
}

function column(name: string): string {
  ident(name);
  if (RESERVED_COLUMNS.has(name)) throw new Error(`${name} is set by the kit, not the caller`);
  return name;
}

function select(columns?: string[]): string {
  return columns && columns.length > 0 ? columns.map(ident).join(', ') : '*';
}

export class UserStore {
  constructor(private readonly db: Database) {}

  all(): User[] {
    return this.db.query('SELECT id, email FROM users ORDER BY id').all() as User[];
  }

  upsert(identity: Identity): User {
    return this.db
      .query(
        `INSERT INTO users (email, sub) VALUES ($email, $sub)
         ON CONFLICT(email) DO UPDATE SET sub = coalesce(excluded.sub, sub), last_seen_at = datetime('now')
         RETURNING id, email`,
      )
      .get({ email: identity.email, sub: identity.sub }) as User;
  }
}

export interface ToolDb {
  forUser(user: User): UserDb;
  users: UserStore;
  close(): void;
}

/**
 * Opens the tool's SQLite file (creating it) and applies the kit's migrations,
 * then the tool's `*.sql` files (if it has any) in name order, each once. It
 * then refuses to start if a tool table has no `user_id` column, is named with
 * a leading `_`, or has a foreign key to another tool table that does not
 * include `user_id`, and installs the isolation triggers `UserDb` relies on.
 */
export function openToolDb(path: string, migrationsDir: string): ToolDb {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path, { create: true, strict: true });
  db.run('PRAGMA journal_mode = WAL');
  db.run('PRAGMA foreign_keys = ON');
  // Without this, a REPLACE conflict deletes the old row without firing its delete trigger.
  db.run('PRAGMA recursive_triggers = ON');
  db.run('PRAGMA busy_timeout = 5000');
  db.run("CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')))");

  const files = (existsSync(migrationsDir) ? readdirSync(migrationsDir) : [])
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => ({ name: f, sql: readFileSync(join(migrationsDir, f), 'utf8') }));
  for (const m of [...KIT_MIGRATIONS, ...files]) {
    if (db.query('SELECT 1 FROM _migrations WHERE name = $name').get({ name: m.name })) continue;
    db.transaction(() => {
      db.run(m.sql);
      db.query('INSERT INTO _migrations (name) VALUES ($name)').run({ name: m.name });
    })();
  }

  const tables = toolTables(db);
  assertUserScoped(db, tables);
  installIsolationTriggers(db, tables);

  return {
    forUser: (user) => new UserDb(db, user.id),
    users: new UserStore(db),
    close: () => db.close(),
  };
}

function toolTables(db: Database): string[] {
  const rows = db
    .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT IN ('users', '_migrations')")
    .all() as { name: string }[];
  return rows.map((r) => {
    if (r.name.startsWith('_')) throw new Error(`table ${r.name}: names starting with _ are reserved for the kit`);
    return ident(r.name);
  });
}

function assertUserScoped(db: Database, tables: string[]): void {
  for (const name of tables) {
    const cols = db.query(`SELECT name FROM pragma_table_info('${name}')`).all() as { name: string }[];
    if (!cols.some((c) => c.name === 'user_id')) throw new Error(`table ${name} has no user_id column; every tool table is per-user`);

    const fks = db.query(`SELECT id, "table" AS target, "from" AS col FROM pragma_foreign_key_list('${name}')`).all() as {
      id: number;
      target: string;
      col: string;
    }[];
    const byFk = new Map<number, { target: string; cols: string[] }>();
    for (const fk of fks) {
      const entry = byFk.get(fk.id) ?? { target: fk.target, cols: [] };
      entry.cols.push(fk.col);
      byFk.set(fk.id, entry);
    }
    for (const { target, cols: fkCols } of byFk.values()) {
      if (target !== 'users' && !fkCols.includes('user_id')) {
        throw new Error(
          `${name} references ${target} without user_id: use FOREIGN KEY (<col>, user_id) REFERENCES ${target}(id, user_id), with UNIQUE (id, user_id) on ${target}`,
        );
      }
    }
  }
}

/**
 * Temp triggers (per connection, so they cannot be dropped by a migration or
 * outlive the kit) compare each written row's `user_id` with the user
 * `UserDb` set for the call; no user set means every write aborts.
 */
function installIsolationTriggers(db: Database, tables: string[]): void {
  db.run('CREATE TEMP TABLE _kit_ctx (user_id INTEGER)');
  db.run('INSERT INTO temp._kit_ctx VALUES (NULL)');
  const abort = (cond: string) => `BEGIN SELECT RAISE(ABORT, 'row does not belong to the current user') WHERE ${cond}; END`;
  const ctx = '(SELECT user_id FROM temp._kit_ctx)';
  for (const t of tables) {
    db.run(`CREATE TEMP TRIGGER _kit_${t}_ins BEFORE INSERT ON main.${t} ${abort(`NEW.user_id IS NOT ${ctx}`)}`);
    db.run(`CREATE TEMP TRIGGER _kit_${t}_upd BEFORE UPDATE ON main.${t} ${abort(`OLD.user_id IS NOT ${ctx} OR NEW.user_id IS NOT OLD.user_id`)}`);
    db.run(`CREATE TEMP TRIGGER _kit_${t}_del BEFORE DELETE ON main.${t} ${abort(`OLD.user_id IS NOT ${ctx}`)}`);
  }
}
