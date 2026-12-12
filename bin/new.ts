#!/usr/bin/env bun
// Start a new tool as a repo of its own:
//   bunx github:cbxm-tools/kit <name> ["Title"] [--host <hostname>] [--dir <path>]
// Writes <dir> (default ./<name>) from template/, pinned to this kit's version, then runs
// `git init` and `bun install`. Nothing here touches the launcher, lynx or Cloudflare:
// a tool runs only on your laptop until it graduates (see the kit's README).
import { cpSync, existsSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const kitRoot = join(import.meta.dir, '..');
const RESERVED = new Set(['launcher', 'kit', 'www', 'api', 'mcp', 'admin', 'mail']);

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  if (i === -1) return undefined;
  const [, value] = args.splice(i, 2);
  if (!value) fail(`--${name} needs a value`);
  return value;
};
const host = flag('host');
const dirArg = flag('dir');
const kitSpec = flag('kit') ?? `github:cbxm-tools/kit#v${JSON.parse(readFileSync(join(kitRoot, 'package.json'), 'utf8')).version}`;
const [name, ...titleWords] = args;

// The name becomes a DNS label (<name>.cbxm.tools) and a container name: letters, digits and
// inner hyphens, no underscore (the launcher's aggregate names tools <slug>_<action>), no "--"
// at positions 3-4 (reserved for punycode).
if (!name || !/^[a-z][a-z0-9-]{0,21}[a-z0-9]$/.test(name) || name.slice(2, 4) === '--') {
  fail('usage: new <name> ["Title"] [--host <hostname>] [--dir <path>]   (name: 2-23 chars, lowercase letters, digits and hyphens)');
}
if (RESERVED.has(name)) fail(`${name} is reserved`);

const title = titleWords.join(' ') || name[0]!.toUpperCase() + name.slice(1);
const hostname = host ?? `${name}.cbxm.tools`;
const dest = resolve(dirArg ?? name);
if (existsSync(dest) && readdirSync(dest).length > 0) fail(`${dest} already exists and is not empty`);

cpSync(join(kitRoot, 'template'), dest, { recursive: true });
renameSync(join(dest, 'gitignore'), join(dest, '.gitignore'));
renameSync(join(dest, 'dockerignore'), join(dest, '.dockerignore'));
for (const file of walk(dest)) {
  const text = readFileSync(file, 'utf8');
  writeFileSync(
    file,
    text.replaceAll('__NAME__', name).replaceAll('__TITLE__', title).replaceAll('__HOST__', hostname).replaceAll('__KIT__', kitSpec),
  );
}

for (const cmd of [['git', 'init', '-q', '-b', 'main'], ['bun', 'install']]) {
  const run = Bun.spawnSync(cmd, { cwd: dest, stdout: 'inherit', stderr: 'inherit' });
  if (run.exitCode !== 0) fail(`${cmd.join(' ')} failed`);
}

console.log(`
created ${dest} (${title}, ${hostname}, kit ${kitSpec})

next:
  1. edit src/actions.ts (the same actions are the web UI, MCP tools at /mcp and JSON at /api)
     and migrations/ (every table needs user_id)
  2. bun run dev
  3. push it anywhere you like, e.g. a new repo cbxm-tools/${name}

to graduate it into cbxm.tools (the launcher repo's docs/RUNBOOK.md, "Graduate a tool"):
  - add it to the launcher's tools.json
  - on lynx: git clone it into ~/apps/cbxm-tools/${name} and mkdir ~/apps/cbxm-tools/data/${name}
  autodeploy builds it at https://${hostname} within a minute.`);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
