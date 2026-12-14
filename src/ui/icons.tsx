import type { Child } from 'hono/jsx';

/** Line icons on a 24-unit grid, 1.8 round strokes, drawn with straight runs and arcs. */
const paths = {
  today: 'M5 4H19Q21 4 21 6V19Q21 21 19 21H5Q3 21 3 19V6Q3 4 5 4Z M3 9H21 M8 2V6 M16 2V6 M9 15L11 17L15 13',
  calendar: 'M5 4H19Q21 4 21 6V19Q21 21 19 21H5Q3 21 3 19V6Q3 4 5 4Z M3 9H21 M8 2V6 M16 2V6 M7 13H8 M12 13H13 M7 17H8',
  upcoming: 'M3 5H13 M3 12H10 M3 19H13 M15 7L20 12L15 17',
  all: 'M3 6L5 8L8 4 M12 6H21 M3 13L5 15L8 11 M12 13H21 M12 20H21',
  inbox: 'M3 14L6 4H18L21 14V20H3Z M3 14H8L10 17H14L16 14H21',
  list: 'M4 5H5 M4 12H5 M4 19H5 M10 5H21 M10 12H21 M10 19H21',
  menu: 'M4 6H20 M4 12H20 M4 18H20',
  folder: 'M3 5H10L12 8H21V19H3Z',
  check: 'M5 12L10 17L20 6',
  circle: 'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12',
  'circle-check': 'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12 M8 12L11 15L16 9',
  search: 'M17 10.5A6.5 6.5 0 1 1 4 10.5A6.5 6.5 0 1 1 17 10.5 M16 16L21 21',
  more: 'M5 12H5.6 M11.7 12H12.3 M18.4 12H19',
  add: 'M5 12H19 M12 5V19',
  close: 'M5 5L19 19 M5 19L19 5',
  back: 'M20 12H4 M11 5L4 12L11 19',
  down: 'M6 9L12 15L18 9',
  right: 'M9 6L15 12L9 18',
  clock: 'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12 M12 7V12L15 14',
  repeat: 'M16 2L20 6L16 10 M20 6H8Q4 6 4 10V12 M8 22L4 18L8 14 M4 18H16Q20 18 20 14V12',
  flag: 'M5 21V4Q9 2 13 4T21 4V14Q17 16 13 14T5 14',
  star: 'M12 3L14.8 9L21 9.8L16.5 14.2L17.7 21L12 17.8L6.3 21L7.5 14.2L3 9.8L9.2 9Z',
  bell: 'M4 17H20L18 14V10Q18 4 12 4Q6 4 6 10V14Z M10 20Q12 22 14 20 M12 2V4',
  trash: 'M3 6H21 M9 6V3H15V6 M6 6L7 21H17L18 6 M10 10V17 M14 10V17',
  notes: 'M4 3H20V15L14 21H4Z M14 21V15H20 M8 8H16 M8 12H12',
  branch: 'M5 3V17H10 M5 7H10 M14 4H20V10H14Z M14 14H20V20H14Z',
  download: 'M12 3V15 M7 10L12 15L17 10 M4 16V20H20V16',
  alert: 'M12 3L22 20H2Z M12 9V13 M12 16V16.3',
  info: 'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12 M12 11V16 M12 7.5V7.6',
  edit: 'M4 16L17 3L21 7L8 20L3 21Z M14 6L18 10',
  undo: 'M9 14L4 9L9 4 M4 9H14Q20 9 20 15Q20 20 14 20H9',
  options: 'M4 7H9 M13 7H20 M9 4V10H13V4Z M4 17H15 M19 17H20 M15 14V20H19V14Z',
  palette:
    'M12 3C7 3 3 7 3 12S7 21 12 21C14 21 14.5 19.5 13.5 18S13 15 15 15H18C20 15 21 14 21 12C21 7 17 3 12 3Z M7.5 11H7.6 M10 7.5H10.1 M14.5 7.5H14.6',
  sun: 'M16 12A4 4 0 1 1 8 12A4 4 0 1 1 16 12 M12 2V4 M12 20V22 M2 12H4 M20 12H22 M5 5L6.5 6.5 M17.5 17.5L19 19 M5 19L6.5 17.5 M17.5 6.5L19 5',
  moon: 'M20 14A8 8 0 1 1 10 4A6.5 6.5 0 0 0 20 14Z',
  play: 'M7 4L19 12L7 20Z',
  pause: 'M8 5V19 M16 5V19',
  previous: 'M19 5L9 12L19 19Z M5 5V19',
  next: 'M5 5L15 12L5 19Z M19 5V19',
} as const;

export type Glyph = keyof typeof paths;

/** Decorative unless given a label: then it is an image with that name. */
export function Icon({ name, size = 20, label, class: cls }: { name: Glyph; size?: number; label?: string; class?: string }) {
  return (
    <svg
      class={cls}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width={name === 'more' ? 3.2 : 1.8}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden={label ? undefined : 'true'}
      aria-label={label}
      role={label ? 'img' : undefined}
    >
      <path d={paths[name]} />
    </svg>
  );
}

export type IconActionProps = {
  name: Glyph;
  /** What it does and, when it is one of many, which item it affects: "Delete Buy milk". */
  label: string;
  /** The one filled action on a view. */
  primary?: boolean;
  danger?: boolean;
  /** A toggle: sets `aria-pressed`. */
  pressed?: boolean;
  /** Opens something: sets `aria-expanded`. */
  expanded?: boolean;
  href?: string;
  type?: 'button' | 'submit';
  [attr: `data-${string}`]: string | undefined;
};

/** A 44px target with a 20–24px drawing, a tooltip and an accessible name. */
export function IconAction({ name, label, primary, danger, pressed, expanded, href, type = 'button', ...rest }: IconActionProps) {
  const cls = ['icon-action', primary && 'icon-action-primary', danger && 'icon-action-danger'].filter(Boolean).join(' ');
  const icon = <Icon name={name} size={primary ? 24 : 20} />;
  return href ? (
    <a class={cls} href={href} aria-label={label} title={label} {...rest}>
      {icon}
    </a>
  ) : (
    <button
      class={cls}
      type={type}
      aria-label={label}
      title={label}
      aria-pressed={pressed === undefined ? undefined : String(pressed)}
      aria-expanded={expanded === undefined ? undefined : String(expanded)}
      {...rest}
    >
      {icon}
    </button>
  );
}

/** An icon beside a field. The icon is the label's content; its text is visually hidden. `name` must be the input's id. */
export function IconField({ name, glyph, label, children }: { name: string; glyph: Glyph; label: string; children: Child }) {
  return (
    <div class="icon-field">
      <label for={name} title={label}>
        <Icon name={glyph} />
        <span class="sr-only">{label}</span>
      </label>
      {children}
    </div>
  );
}
