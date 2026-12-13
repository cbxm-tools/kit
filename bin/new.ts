#!/usr/bin/env bun
// Start a new tool as a repo of its own:
//   bunx github:cbxm-tools/kit <name> ["Title"] [--host <hostname>] [--dir <path>] [--android]
// Writes <dir> (default ./<name>) from template/, pinned to this kit's version, then runs
// `git init` and `bun install`. Nothing here touches the launcher, lynx or Cloudflare:
// a tool runs only on your laptop until it graduates (see the kit's README).
import { appendFileSync, cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const kitRoot = join(import.meta.dir, '..');
const ANDROID_NOTES = `
## Android app

\`android/\` is the native app (Kotlin + Compose + Room), scaffolded from the private android-kit repo; release, R2 hosting and self-update are in \`android/CLAUDE.md\`. It calls this tool's \`/api/<action>\`. The server image ignores \`android/\` (.dockerignore). \`.github/workflows/android-release.yml\` signs and publishes the APK to cbxm.io on pushes to main that touch \`android/\`; every app is listed at https://cbxm.io/apps/.
`;
const RESERVED = new Set(['launcher', 'kit', 'www', 'api', 'mcp', 'admin', 'mail']);

const args = process.argv.slice(2);
const android = args.includes('--android');
if (android) args.splice(args.indexOf('--android'), 1);
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  if (i === -1) return undefined;
  const [, value] = args.splice(i, 2);
  if (!value) fail(`--${name} needs a value`);
  return value;
};
const androidKit = flag('android-kit') ?? 'git@github.com:cbxm-tools/android-kit.git';
const host = flag('host');
const dirArg = flag('dir');
const kitSpec = flag('kit') ?? `github:cbxm-tools/kit#v${JSON.parse(readFileSync(join(kitRoot, 'package.json'), 'utf8')).version}`;
const [name, ...titleWords] = args;

// The name becomes a DNS label (<name>.cbxm.tools) and a container name: letters, digits and
// inner hyphens, no underscore (the launcher's aggregate names tools <slug>_<action>), no "--"
// at positions 3-4 (reserved for punycode).
if (!name || !/^[a-z][a-z0-9-]{0,21}[a-z0-9]$/.test(name) || name.slice(2, 4) === '--') {
  fail('usage: new <name> ["Title"] [--host <hostname>] [--dir <path>] [--android]   (name: 2-23 chars, lowercase letters, digits and hyphens)');
}
if (RESERVED.has(name)) fail(`${name} is reserved`);

const title = titleWords.join(' ') || name[0]!.toUpperCase() + name.slice(1);
const hostname = host ?? `${name}.cbxm.tools`;
const dest = resolve(dirArg ?? name);
if (existsSync(dest) && readdirSync(dest).length > 0) fail(`${dest} already exists and is not empty`);

if (android && name.includes('-')) fail('--android: the name cannot contain hyphens (the app slug is the package\'s last segment, io.cbxm.<name>)');
if (android && !/^[A-Za-z][A-Za-z0-9 ]*$/.test(title)) fail(`--android: the title "${title}" must be letters, digits and spaces, starting with a letter`);
const androidPackage = `io.cbxm.${name}`;
// The Android template is a private repo: fetch it before writing anything, so no access fails early.
const androidDir = android ? fetchAndroidKit() : undefined;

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

if (androidDir) {
  appendFileSync(join(dest, '.dockerignore'), 'android\n.github\n');
  appendFileSync(join(dest, 'CLAUDE.md'), ANDROID_NOTES);
  const run = Bun.spawnSync(
    [join(androidDir, 'scripts/new-app.sh'), join(dest, 'android'), androidPackage, title, '--tool', name, ...(host ? ['--host', hostname] : [])],
    { stdout: 'inherit', stderr: 'inherit' },
  );
  rmSync(androidDir, { recursive: true, force: true });
  if (run.exitCode !== 0) {
    rmSync(dest, { recursive: true, force: true });
    fail('android-kit scaffold failed; nothing was written');
  }
}

for (const cmd of [['git', 'init', '-q', '-b', 'main'], ['bun', 'install']]) {
  const run = Bun.spawnSync(cmd, { cwd: dest, stdout: 'inherit', stderr: 'inherit' });
  if (run.exitCode !== 0) fail(`${cmd.join(' ')} failed`);
}

const androidNext = `

the Android app is in android/ (${androidPackage}, talks to https://${hostname}); .github/workflows/android-release.yml builds and publishes it on pushes touching android/.
nothing is registered yet. With the repo pushed to GitHub, do these by hand:
  1. cd android && ./scripts/register-app.sh   Firebase app + google-services.json (push), cbxm.io App Links entry, Access OAuth redirect (login); needs firebase-tools, cf, jq logged in
  2. ./scripts/setup-release-secrets.sh <owner>/${name}   release keystore + R2_* secrets as GitHub secrets
     R2_ACCESS_KEY_ID must be the 32-character S3 Access Key ID, not the Cloudflare API token id
  3. first release: run the android-release workflow by hand with first_release=true (later pushes publish on their own)
  4. ./scripts/dev.sh run   install on a device`;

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
  autodeploy builds it at https://${hostname} within a minute.${androidDir ? androidNext : ''}`);


function fetchAndroidKit(): string {
  const dir = mkdtempSync(join(tmpdir(), 'android-kit-'));
  const clone = Bun.spawnSync(['git', 'clone', '--depth', '1', '-q', androidKit, dir], { stdout: 'ignore', stderr: 'pipe', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  if (clone.exitCode !== 0) {
    rmSync(dir, { recursive: true, force: true });
    fail(`--android needs access to the private android-kit repo (${androidKit}); git clone failed:\n${clone.stderr.toString().trim()}\nCheck \`ssh -T git@github.com\` and that your account is in cbxm-tools.`);
  }
  return dir;
}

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
