// A plate of the common dandelion (Taraxacum officinale), drawn by hand for this example. Ink is
// currentColor so it follows the palette; the fixed colors are the plant's own (petals, leaves, root).
const YELLOW = '#f2bf0d';
const LEAF = '#6a9a37';
const LEAF_DARK = '#4f7a2a';
const STEM = '#9bb866';
const ROOT = '#9a7650';
const SEED = '#a68b5f';

// Strap-shaped ray florets fanned over the top of the head, each a tiny flower with one toothed "petal".
const RAYS = Array.from({ length: 27 }, (_, i) => {
  const a = ((-172 + i * (164 / 26)) * Math.PI) / 180;
  const len = i % 2 ? 46 : 40;
  const f = (n: number) => Math.round(n * 10) / 10;
  return { x1: f(180 + Math.cos(a) * 9), y1: f(100 + Math.sin(a) * 7), x2: f(180 + Math.cos(a) * len), y2: f(100 + Math.sin(a) * len * 0.92) };
});

export const PlateArt = () => (
  <>
    <path d="M20 330H340" stroke="currentColor" stroke-width="1.2" stroke-dasharray="3 5" opacity="0.5" />
    <text x="24" y="324" font-family="'Plex Mono', monospace" font-size="10" fill="currentColor" opacity="0.7">
      ground
    </text>

    <g stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round">
      {/* taproot, with a few lateral rootlets */}
      <path d="M172 330C169 362 175 396 180 432C185 396 191 362 188 330Z" fill={ROOT} />
      <path d="M174 372C162 380 156 390 152 400M187 384C198 392 203 400 205 410" fill="none" stroke={ROOT} stroke-width="3" />

      {/* rosette: two deeply lobed leaves, lobes pointing back toward the base, and one rising */}
      <path
        d="M176 330L176.6 307.4L160.1 311.1L160 287.6L141.2 298.8L136.7 274.7L118.9 290.5L109.5 270L94.1 286.3L81 273.9L67.8 286.7L46 292L67.9 294L79.6 307.1L92.9 296.7L100.9 316.5L115.9 301.5L119.6 323.8L137 308.3L137.2 328.9L156 317.1L155.3 332.8Z"
        fill={LEAF}
      />
      <path d="M176 330C150 300 100 285 46 292" fill="none" stroke={LEAF_DARK} stroke-width="1.6" />
      <path
        d="M184 330L205.5 332.1L205.1 316L224.5 327.2L224.7 306.3L242.9 321.2L246.3 298.7L262.2 313L269.9 292.9L284 302.7L295.5 289.1L318 286L295.3 281.8L281.2 269.6L268.4 282.6L252.1 266.9L243 287.7L224.5 272.6L220.2 297L200.9 286.3L200.8 310L183.9 306.9Z"
        fill={LEAF}
      />
      <path d="M184 330C212 298 262 282 318 286" fill="none" stroke={LEAF_DARK} stroke-width="1.6" />
      <path
        d="M178 330L184.7 303.4L172.1 298.2L175.4 275.2L160.3 274.5L156.9 255.2L144.3 256.3L128 246L140.4 260.3L137.9 272.1L154.4 278.5L147.8 291.4L167 300.3L160.6 311.5Z"
        fill={LEAF}
      />
      <path d="M178 330C172 290 150 262 128 246" fill="none" stroke={LEAF_DARK} stroke-width="1.4" />

      {/* hollow, leafless flower stalk (scape) */}
      <path d="M180 332C181 280 178 200 180 124" fill="none" stroke="currentColor" stroke-width="9" />
      <path d="M180 332C181 280 178 200 180 124" fill="none" stroke={STEM} stroke-width="6" />

      {/* ray florets, over a solid centre so the head has no gap */}
      <ellipse cx="180" cy="102" rx="22" ry="10" fill={YELLOW} stroke="none" />
      {RAYS.map((r) => (
        <line x1={r.x1} y1={r.y1} x2={r.x2} y2={r.y2} stroke="currentColor" stroke-width="8.6" />
      ))}
      {RAYS.map((r) => (
        <line x1={r.x1} y1={r.y1} x2={r.x2} y2={r.y2} stroke={YELLOW} stroke-width="6.4" />
      ))}

      {/* involucre: inner bracts stand upright; the outer ones bend back toward the stalk */}
      <path d="M165 100C163 112 166 122 172 128L180 126L188 128C194 122 197 112 195 100C190 106 170 106 165 100Z" fill={LEAF} />
      <path d="M172 118C160 118 150 124 146 136C156 134 166 132 174 128Z" fill={LEAF_DARK} />
      <path d="M188 118C200 118 210 124 214 136C204 134 194 132 186 128Z" fill={LEAF_DARK} />
      <path d="M174 126C164 132 160 142 160 152C168 146 174 138 177 130Z" fill={LEAF_DARK} />
      <path d="M186 126C196 132 200 142 200 152C192 146 186 138 183 130Z" fill={LEAF_DARK} />

      {/* a ripe seed: one achene with its beak and parachute of hairs (pappus) */}
      <g stroke-width="1" fill="none">
        {Array.from({ length: 13 }, (_, i) => {
          const a = ((-165 + i * (150 / 12)) * Math.PI) / 180;
          return <line x1="300" y1="166" x2={Math.round((300 + Math.cos(a) * 34) * 10) / 10} y2={Math.round((166 + Math.sin(a) * 34) * 10) / 10} />;
        })}
        <path d="M300 166V206" stroke-width="1.6" />
      </g>
      <path d="M300 204C294 212 294 226 300 238C306 226 306 212 300 204Z" fill={SEED} />
    </g>
  </>
);
