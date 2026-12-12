# @cbxm-tools/kit

The shared kit every cbxm.tools tool is built on: the app factory (Access JWT auth, users, CSRF, security headers, SQLite + migrations, actions as web + MCP + JSON API, PWA, GlitchTip reporting) and the "notebook" design system (`@cbxm-tools/kit/ui`: tokens, base CSS, Hono JSX components, the one client script). Each tool is its own repo and depends on a tagged version of this one.

## Versions

Tools depend on `github:cbxm-tools/kit#vX.Y.Z`. To release: bump `version` in `package.json`, merge, then tag `main` `vX.Y.Z` and push the tag. Never move or delete a tag a tool may pin. A tool picks up a release when its own `package.json` is bumped, so a kit change never redeploys anything by itself. Breaking changes bump the minor version while we are on 0.x; say what a tool has to change in the tag's release notes.

## New tool

```sh
bunx github:cbxm-tools/kit <name> ["Title"] [--host <hostname>] [--android]
```

writes `./<name>` from `template/` (a whole repo: Dockerfile, compose.yml, CLAUDE.md, a starter action and migration) pinned to this kit version. Graduating it into cbxm.tools is in the launcher repo's `docs/RUNBOOK.md`.

From a kit checkout the same thing is `bun run new -- <name> …`. `--android` also gives the tool a native app in `android/` (server at the repo root, app beside it, like cbxm-tools/todo). It clones the private `cbxm-tools/android-kit` over SSH (clear error without access; nothing is written then), runs its tool mode with package `io.cbxm.<name>` (names with hyphens are rejected: the app slug is the package's last segment) and the title as app name, points the app at `https://<name>.cbxm.tools`, adds `android` and `.github` to `.dockerignore` (app changes never rebuild the server image) and writes `.github/workflows/android-release.yml` (path-filtered to `android/`, version code = live `latest.json` + 1; a missing live `latest.json` fails the job, so the first release is a manual run with `first_release=true`). Nothing is registered: the command prints the explicit steps (`android/scripts/register-app.sh` for Firebase, cbxm.io App Links and the Access redirect; `setup-release-secrets.sh <owner/repo>` for the GitHub secrets; `R2_ACCESS_KEY_ID` must be the 32-character S3 Access Key ID). Everything account-specific lives in android-kit, never here. Standalone apps without a server use android-kit's `new-app.sh` directly.

## Kit conventions

- **Actions once, everywhere.** `defineAction({ name, title, description, input: z.object(...), handler({ user, db }, input) })`. The same list is the web UI (`run(user, action, input)`), MCP tools (`/mcp`) and the JSON API (`POST /api/<action>`, `GET /api`). The launcher's `/mcp` aggregates every registered tool's `/api` as `<slug>_<action>` tools, forwarding the caller's Access JWT; so action names are snake_case (`^[a-z][a-z0-9_]*$`), `<slug>_<name>` stays within 64 characters, and a tool's slug has no underscore. The launcher's own actions are prefixed `launcher_`. Never write logic in a route that an action should own. Set `readOnly` / `destructive` honestly: they become MCP annotations. Throw `ActionError(message, 400|404|409)` for refusals the caller can act on; anything else is a 500 and is reported to GlitchTip.
- **`summary` action (optional).** Named exactly `summary`, input `z.object({})`, returns `Summary` (`{title, value?, detail?, href?, status?: ok|warn|danger}`). The launcher shows it on the tool's card; cbxm.app reads it over `/api/summary`. Keep it cheap.
- **`submit_feedback` (built in).** Every tool serves it beside its own actions, so Claude can file a bug or a missing capability when a tool fails or can't do what was asked. With `FEEDBACK_GITHUB_TOKEN` set it opens an issue in `cbxm-tools/<name>` (override with `createApp({ feedback: { repo } })`; push uses `cbxm-io/push`); without one, or if GitHub refuses, it goes to GlitchTip as a message, else to the log. The launcher passes `feedback: false` and serves the one `submit_feedback` on the shared connector, routed by `tool`; it leaves each tool's own out of the aggregate. A tool may not define an action of that name without `feedback: false`.
- **Per-user data via `db` (`UserDb`).** `get/list/insert/update/remove` add `user_id` themselves. `db.raw` is for SQL they cannot express and its SELECTs must filter `user_id = $user` yourself.
- **Schema rules** (the kit refuses to start otherwise): every table has `user_id`; child tables use composite FKs `FOREIGN KEY (parent_id, user_id) REFERENCES parent(id, user_id)` with `UNIQUE (id, user_id)` on the parent; child FKs are `ON DELETE CASCADE` or `RESTRICT`, never `SET NULL`; `UNIQUE` constraints include `user_id`; table names do not start with `_`. An id stored or compared without a foreign key (a pointer to a sibling row, an id inside a key sent to another tool, a row deleted by id after an `await`) needs `id INTEGER PRIMARY KEY AUTOINCREMENT`: a plain rowid reuses the highest deleted id. Migrations are `migrations/NNN-name.sql`, applied once in order; never edit one that has shipped.
- **No inline styles or scripts.** The CSP is `default-src 'self'`. Style with classes in the kit's `assets/ui.css`; client code is a file served by the tool (the kit's `assets/ui.js` is the one shared script). Components come from `@cbxm-tools/kit/ui`.
- **Routes.** Web routes are same-origin only (`Sec-Fetch-Site`), bodies must be form or JSON. `/mcp` and `/api/*` are the only non-browser entry points (no `Sec-Fetch-Site` accepted, JSON bodies only). `/api`, `/mcp`, `/healthz`, `/_ui`, `/manifest.webmanifest` and `/icon.svg` belong to the kit.
- **Auth.** Every request is verified against the Access JWT (`Cf-Access-Jwt-Assertion`). Humans carry an email; service tokens carry `common_name` and act as the user `SERVICE_TOKENS=<client_id>=<email>` maps them to; unmapped tokens are refused. `AUTH_MODE=dev` is for a laptop only.
- **Calls between tools.** `kit.callTool(tool, user, action, input)` runs another tool's action as that user over its internal API (port 3001, never routed by Traefik, authenticated by an `INTERNAL_SECRET`-signed assertion addressed to that tool). The callee's `server.ts` must serve `kit.internal` on `INTERNAL_PORT`. Never accept a user named by a request on the public port. The caller keeps its input within the callee's zod limits, and treats a 4xx other than 401/403/408/429 as permanent (drop and report; retrying cannot help) and anything else as transient. Details in the launcher repo's `docs/RUNBOOK.md`.
- **Background work** (schedulers) uses `kit.system`: `users()` and `db(user)`, the same scoped `UserDb` an action gets. Start loops in `server.ts`, not in the app factory, so tests drive them by hand.
- **Hosts.** A tool is `<slug>.cbxm.tools` unless the launcher's `tools.json` entry has `host` (push is `push.cbxm.io`); such a host must be added to the same Access application by hand (the launcher's runbook).
- **Config** comes from the shared `.env` on lynx (`~/apps/cbxm-tools/.env`; the launcher repo's `.env.example` documents it): `AUTH_MODE`, `CF_ACCESS_AUD`, `CF_ACCESS_TEAM`, `SERVICE_TOKENS`, `SENTRY_DSN`, `INTERNAL_SECRET`, `FEEDBACK_GITHUB_TOKEN`. Anything new a tool needs goes in that `.env.example` too.
- **PWA.** Pass `title` to `createApp`; the kit serves the manifest and a monogram icon and the `Shell` links them.

## Testing

Test critical flows only: authentication and user isolation, cross-site protection, anything that can lose or leak data (migrations, backups). Not UI rendering, copy, helpers or scripts that fail loudly. Tests call the real app (`createApp` with `createTestAccess` from `@cbxm-tools/kit/testing`, `dbPath: ':memory:'`), never mocks. A change to a tool adds a case to that tool's existing test file. No exact-count pins.

```sh
bun test
bun run typecheck
```

