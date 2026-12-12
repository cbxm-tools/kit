# __TITLE__

A cbxm.tools tool: `__HOST__`, one container, per-user SQLite. Built on the kit (`@cbxm-tools/kit`, pinned by tag in `package.json`). The kit's conventions (actions, per-user `db`, schema rules, routes, auth, calls between tools) are in `node_modules/@cbxm-tools/kit/CLAUDE.md`: read it before changing anything here.

## Develop

```sh
bun install
bun run dev          # AUTH_MODE=dev, data in /tmp/__NAME__
bun test
bun run typecheck
```

Edit `src/actions.ts` and `migrations/` (`NNN-name.sql`, applied once in order; never edit one that has shipped).

## Kit upgrades

Change the tag in `package.json` (`github:cbxm-tools/kit#vX.Y.Z`), `bun install`, run the tests, merge. Only this tool rebuilds.

## Deploy

Once graduated (checked out on lynx at `~/apps/cbxm-tools/__NAME__` and listed in the launcher's `tools.json`), merging to `main` deploys within a minute. Before that it runs nowhere but your laptop.
