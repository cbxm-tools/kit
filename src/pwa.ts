import type { Hono } from 'hono';
import type { KitEnv } from './types.ts';

const LIGHT_BG = '#f3eee4';
const DARK_BG = '#1b1916';

export interface PwaOptions {
  /** The tool's name: seeds the accent color. */
  name: string;
  /** Shown as the app name; its first letter is the icon's monogram. */
  title: string;
}

/** A hue from the name, so each tool's icon is distinct and stable. */
function accentFor(name: string): string {
  const hue = Number(BigInt.asUintN(32, BigInt(Bun.hash(name)))) % 360;
  const [r, g, b] = hslToRgb(hue / 360, 0.38, 0.36);
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [f(0), f(8), f(4)];
}

/** Full-bleed square so the same file serves as a regular and a maskable icon: the monogram stays inside the maskable safe zone. */
export function iconSvg({ name, title }: PwaOptions): string {
  const letter = (title.trim()[0] ?? name[0] ?? '?').toUpperCase().replace(/[<>&"']/g, '?');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="${accentFor(name)}"/><text x="256" y="256" fill="#faf7f1" font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-size="260" font-weight="700" text-anchor="middle" dominant-baseline="central">${letter}</text></svg>`;
}

export function manifest(options: PwaOptions) {
  return {
    name: options.title,
    short_name: options.title,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: LIGHT_BG,
    theme_color: LIGHT_BG,
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
  };
}

/** `/manifest.webmanifest` and `/icon.svg`. The Shell links them; browsers fetch them with the Access cookie (`crossorigin="use-credentials"`). */
export function mountPwa(app: Hono<KitEnv>, options: PwaOptions): void {
  const cache = { 'Cache-Control': 'public, max-age=3600' };
  app.get('/manifest.webmanifest', (c) => c.body(JSON.stringify(manifest(options)), 200, { 'Content-Type': 'application/manifest+json', ...cache }));
  app.get('/icon.svg', (c) => c.body(iconSvg(options), 200, { 'Content-Type': 'image/svg+xml', ...cache }));
}
