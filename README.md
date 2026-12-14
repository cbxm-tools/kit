# @cbxm-tools/kit

Shared kit for cbxm.tools tools. `CLAUDE.md` has the conventions and how versions and new tools work.

A tool is a set of **actions** (`name`, zod `input`, `handler({ user, db }, input)`). Web routes call them with `run(user, action, input)`; `/mcp` exposes the same list as MCP tools and `POST /api/<action>` as JSON, so the UI, Claude and cbxm.app cannot drift.

What the kit guarantees: it refuses to start if a table has no `user_id` or a foreign key between tool tables leaves `user_id` out (child tables use `FOREIGN KEY (parent_id, user_id) REFERENCES parent(id, user_id)` with `UNIQUE (id, user_id)` on the parent; see `template/migrations`), and per-connection triggers (with `recursive_triggers` on, so REPLACE conflicts are covered) abort any write to a row that is not the calling user's, including through `db.raw`. Child foreign keys must be `ON DELETE CASCADE` or `RESTRICT`, never `SET NULL`, and any `UNIQUE` constraint should include `user_id`; names starting with `_` are reserved. It does not stop a `db.raw` SELECT from reading another user's rows.

## Design

`DESIGN.md` is the notebook design system: principles, the seven palettes, component use, density, illustration. `bun run example` serves a living field-guide page built only from kit exports (<http://localhost:3100>).

## Develop

```sh
bun install
bun test
bun run typecheck
```
