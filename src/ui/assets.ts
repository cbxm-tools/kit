import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface Asset {
  path: string;
  type: string;
  /** Hashed assets are linked with `?v=<hash>` and cached for good. */
  version: string | null;
}

const dir = (name: string) => fileURLToPath(new URL(`../../assets/${name}`, import.meta.url));

function hashed(name: string, type: string): Asset {
  const path = dir(name);
  return { path, type, version: Bun.hash(readFileSync(path)).toString(36) };
}

function local(name: string, type: string): Asset {
  return { path: dir(name), type, version: null };
}

function font(specifier: string): Asset {
  return { path: fileURLToPath(import.meta.resolve(specifier)), type: 'font/woff2', version: null };
}

export const ASSETS: Record<string, Asset> = {
  'ui.css': hashed('ui.css', 'text/css; charset=utf-8'),
  'ui.js': hashed('ui.js', 'text/javascript; charset=utf-8'),
  'source-serif-4.woff2': local('source-serif-4.woff2', 'font/woff2'),
  'source-serif-4-italic.woff2': local('source-serif-4-italic.woff2', 'font/woff2'),
  'plex-sans.woff2': font('@fontsource-variable/ibm-plex-sans/files/ibm-plex-sans-latin-wght-normal.woff2'),
  'plex-sans-italic.woff2': font('@fontsource-variable/ibm-plex-sans/files/ibm-plex-sans-latin-wght-italic.woff2'),
  'plex-mono-400.woff2': font('@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2'),
  'plex-mono-500.woff2': font('@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2'),
};

/** URL a page links an asset by. Served by the kit under `/_ui/`. */
export function assetUrl(name: keyof typeof ASSETS & string): string {
  const asset = ASSETS[name]!;
  return `/_ui/${name}${asset.version ? `?v=${asset.version}` : ''}`;
}
