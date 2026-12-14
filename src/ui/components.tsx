import type { Child, FC, PropsWithChildren } from 'hono/jsx';
import { assetUrl } from './assets.ts';
import { AppearancePicker, type PaletteName } from './choices.tsx';
import { Icon, IconAction, type Glyph } from './icons.tsx';

type Cls = { class?: string };
const cx = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' ');

export interface NavItem {
  href: string;
  label: string;
  current?: boolean;
}

/**
 * Page frame: top bar (brand, tool name, user, Appearance), optional band, optional tabs, content, toast host.
 * `palette` is the app's default; the user's own choice (Appearance sheet) wins and can be reset.
 * `band` is a <Band> shown as a continuous header field with the top bar.
 */
export const Shell: FC<
  PropsWithChildren<{
    title: string;
    /** The tool's name, shown after the brand. */
    tool?: string;
    toolHref?: string;
    user?: { email: string };
    nav?: NavItem[];
    wide?: boolean;
    homeHref?: string;
    palette?: PaletteName;
    band?: Child;
    /** Set false to leave out the Appearance button and sheet (a tool that renders its own `<AppearancePicker />`). */
    appearance?: boolean;
    /** Extra `<head>` content: the tool's own stylesheet and script, served by the tool. */
    head?: Child;
  }>
> = ({ title, tool, toolHref = '/', user, nav, wide, homeHref = 'https://cbxm.tools', palette, band, appearance = true, head, children }) => (
  <html lang="en" data-palette={palette} data-app-palette={palette}>
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content" />
      <meta name="color-scheme" content="dark light" />
      <meta name="theme-color" content="#f6f2ea" media="(prefers-color-scheme: light)" />
      <meta name="theme-color" content="#161513" media="(prefers-color-scheme: dark)" />
      <link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials" />
      <link rel="icon" href="/icon.svg" type="image/svg+xml" />
      <title>{tool ? `${title} · ${tool} · cbxm.tools` : `${title} · cbxm.tools`}</title>
      <link rel="stylesheet" href={assetUrl('ui.css')} />
      <script src={assetUrl('ui.js')}></script>
      {head}
    </head>
    <body>
      <header class={cx('topbar', band ? 'topbar-band' : undefined)}>
        <a class="brand" href={homeHref}>
          <span class="brand-mark"></span>
          cbxm.tools
        </a>
        {tool && (
          <>
            <span class="crumb-sep">/</span>
            <a class="crumb" href={toolHref}>
              {tool}
            </a>
          </>
        )}
        <span class="spacer"></span>
        {user && <span class="topbar-user" title={user.email}>{user.email}</span>}
        {appearance && <IconAction name="palette" label="Appearance (t)" aria-haspopup="dialog" data-sheet-open="cbxm-appearance" data-key="t" />}
      </header>
      {band}
      <main class={cx('page', wide && 'wide')}>
        {nav && <Tabs items={nav} />}
        {children}
      </main>
      {appearance && (
        <Sheet id="cbxm-appearance" title="Appearance">
          <AppearancePicker />
        </Sheet>
      )}
      <div class="toasts" data-toasts aria-live="polite"></div>
    </body>
  </html>
);

/** A header field in the palette's band colors, for the page's name and its one-line state. Pass it to `<Shell band={…}>`. */
export const Band: FC<{ title: string; kicker?: Child; meta?: Child; actions?: Child; wide?: boolean }> = ({ title, kicker, meta, actions, wide }) => (
  <div class="band">
    <div class={cx('band-inner', wide && 'wide')}>
      <div>
        {kicker && <div class="band-kicker">{kicker}</div>}
        <h1>{title}</h1>
        {meta && <div class="band-meta">{meta}</div>}
      </div>
      {actions && <div class="band-actions">{actions}</div>}
    </div>
  </div>
);

export const PageHead: FC<{ title: string; subtitle?: Child; actions?: Child }> = ({ title, subtitle, actions }) => (
  <div class="page-head">
    <div>
      <h1>{title}</h1>
      {subtitle && <p>{subtitle}</p>}
    </div>
    {actions && <div class="row">{actions}</div>}
  </div>
);

type ButtonProps = PropsWithChildren<
  Cls & {
    variant?: 'default' | 'primary' | 'ghost' | 'danger';
    size?: 'sm';
    href?: string;
    type?: 'button' | 'submit';
    block?: boolean;
    [attr: `data-${string}`]: string | undefined;
  }
>;

export const Button: FC<ButtonProps> = ({ variant = 'default', size, href, type = 'button', block, class: cls, children, ...rest }) => {
  const className = cx('btn', variant !== 'default' && `btn-${variant}`, size && `btn-${size}`, block && 'btn-block', cls);
  return href ? (
    <a class={className} href={href} {...rest}>
      {children}
    </a>
  ) : (
    <button class={className} type={type} {...rest}>
      {children}
    </button>
  );
};

type InputProps = Cls & {
  name: string;
  id?: string;
  type?: string;
  value?: string;
  placeholder?: string;
  required?: boolean;
  autofocus?: boolean;
  autocomplete?: string;
  maxlength?: number;
  /** For an input with no visible label (a capture field in an `ActionBar`). */
  'aria-label'?: string;
  [attr: `data-${string}`]: string | undefined;
};

export const Input: FC<InputProps> = ({ class: cls, id, ...rest }) => <input class={cx('input', cls)} id={id ?? rest.name} {...rest} />;

export const Textarea: FC<Omit<InputProps, 'type'> & { rows?: number }> = ({ class: cls, id, value, ...rest }) => (
  <textarea class={cx('input', cls)} id={id ?? rest.name} {...rest}>
    {value}
  </textarea>
);

export const Select: FC<PropsWithChildren<Cls & { name: string; id?: string; required?: boolean }>> = ({ class: cls, id, children, ...rest }) => (
  <select class={cx('input', cls)} id={id ?? rest.name} {...rest}>
    {children}
  </select>
);

/** Label, control, hint and error as one unit; `for` must be the control's id (its name by default). */
export const Field: FC<PropsWithChildren<{ label: string; for: string; hint?: string; error?: string }>> = ({ label, for: htmlFor, hint, error, children }) => (
  <div class="field">
    <label for={htmlFor}>{label}</label>
    {children}
    {hint && !error && <span class="hint">{hint}</span>}
    {error && <span class="error">{error}</span>}
  </div>
);

export const List: FC<PropsWithChildren> = ({ children }) => <ul class="list">{children}</ul>;

/**
 * One ledger row. `leading` takes selection or completion (an `IconAction` with `pressed`), `aside` a short
 * mono fact (a time, an amount), `trailing` the row's own actions. `current` marks the selected row.
 */
export const ListRow: FC<{ title: Child; meta?: Child; leading?: Child; aside?: Child; trailing?: Child; href?: string; current?: boolean }> = ({
  title,
  meta,
  leading,
  aside,
  trailing,
  href,
  current,
}) => {
  const aria = current ? 'true' : undefined;
  // Keep sibling actions outside the link. Plain linked rows retain their full-width target.
  const split = href && (leading || trailing || aside);
  const content = (
    <>
      <div class="list-title">{title}</div>
      {meta && <div class="list-meta">{meta}</div>}
    </>
  );
  const body = (
    <>
      {leading && <div class="list-lead">{leading}</div>}
      {split ? (
        <a class="list-main" href={href} aria-current={aria}>{content}</a>
      ) : (
        <div class="list-main">{content}</div>
      )}
      {aside && <div class="list-aside">{aside}</div>}
      {trailing}
    </>
  );
  return href && !split ? (
    <li>
      <a class="list-row" href={href} aria-current={aria}>
        {body}
      </a>
    </li>
  ) : (
    <li class="list-row" aria-current={split ? undefined : aria}>
      {body}
    </li>
  );
};

/** A heading, its quiet count and optional actions over a `<List>`. Omit what the heading already says from the rows. */
export const ListGroup: FC<PropsWithChildren<{ title: string; count?: number | string; actions?: Child }>> = ({ title, count, actions, children }) => (
  <section class="group">
    <div class="group-head">
      <h2>{title}</h2>
      {count !== undefined && <span class="group-count">{count}</span>}
      {actions}
    </div>
    {children}
  </section>
);

export const Card: FC<PropsWithChildren<Cls & { href?: string; title?: string }>> = ({ href, title, class: cls, children }) => {
  const inner = (
    <>
      {title && <h3>{title}</h3>}
      {children}
    </>
  );
  return href ? (
    <a class={cx('card', cls)} href={href}>
      {inner}
    </a>
  ) : (
    <div class={cx('card', cls)}>{inner}</div>
  );
};

/** A native `<dialog>`. Open it with a control carrying `data-sheet-open="<id>"`. */
export const Sheet: FC<PropsWithChildren<{ id: string; title: string }>> = ({ id, title, children }) => (
  <dialog class="sheet" id={id} aria-label={title}>
    <div class="sheet-head">
      <h3>{title}</h3>
      <IconAction name="close" label="Close" data-sheet-close="" />
    </div>
    <div class="sheet-body">{children}</div>
  </dialog>
);

/** A static toast. The Shell hosts the live ones: call `window.cbxmTools.toast(msg)` or put `data-toast-msg` on a control. */
export const Toast: FC<PropsWithChildren<{ tone?: 'ok' | 'danger' }>> = ({ tone, children }) => (
  <div class={cx('toast', tone && `toast-${tone}`)} role="status">
    {children}
  </div>
);

/**
 * The view's next action, fixed to the bottom edge in thumb reach and above the keyboard. Put 2–4 `BarAction`s
 * in it, or a form (an input and a submit `BarAction`) for capture. Change it per view; every action has a caption.
 */
export const ActionBar: FC<PropsWithChildren<{ label: string }>> = ({ label, children }) => (
  <div class="actionbar" role="group" aria-label={label}>
    <div class="actionbar-inner">{children}</div>
  </div>
);

/** An icon over a caption. `primary` is the filled one: icon beside caption, wider. A link when `href` is given. */
export const BarAction: FC<{
  name: Glyph;
  label: string;
  primary?: boolean;
  current?: boolean;
  href?: string;
  type?: 'button' | 'submit';
  [attr: `data-${string}`]: string | undefined;
}> = ({ name, label, primary, current, href, type = 'button', ...rest }) => {
  const cls = cx('bar-action', primary && 'bar-action-primary');
  const body = (
    <>
      <Icon name={name} size={primary ? 22 : 20} />
      <span>{label}</span>
    </>
  );
  return href ? (
    <a class={cls} href={href} aria-current={current ? 'page' : undefined} {...rest}>
      {body}
    </a>
  ) : (
    <button class={cls} type={type} {...rest}>
      {body}
    </button>
  );
};

export const EmptyState: FC<PropsWithChildren<{ title: string }>> = ({ title, children }) => (
  <div class="empty">
    <div class="empty-icon"></div>
    <h3>{title}</h3>
    <p>{children}</p>
  </div>
);

export const Stat: FC<{ label: string; value: Child; delta?: Child }> = ({ label, value, delta }) => (
  <div class="stat">
    <div class="stat-label">{label}</div>
    <div class="stat-value">{value}</div>
    {delta && <div class="stat-delta">{delta}</div>}
  </div>
);

export const Badge: FC<PropsWithChildren<{ tone?: 'accent' | 'ok' | 'warn' | 'danger' }>> = ({ tone, children }) => (
  <span class={cx('badge', tone && `badge-${tone}`)}>{children}</span>
);

export const Tabs: FC<{ items: NavItem[] }> = ({ items }) => (
  <nav class="tabs">
    {items.map((item) => (
      <a class="tab" href={item.href} aria-current={item.current ? 'page' : undefined}>
        {item.label}
      </a>
    ))}
  </nav>
);

export const Table: FC<PropsWithChildren<{ head: { label: string; num?: boolean }[] }>> = ({ head, children }) => (
  <div class="table-wrap">
    <table class="table">
      <thead>
        <tr>
          {head.map((h) => (
            <th class={h.num ? 'num' : undefined}>{h.label}</th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  </div>
);

export const Kbd: FC<PropsWithChildren> = ({ children }) => <kbd>{children}</kbd>;
