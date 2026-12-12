import type { Child, FC, PropsWithChildren } from 'hono/jsx';
import { assetUrl } from './assets.ts';

type Cls = { class?: string };
const cx = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' ');

export interface NavItem {
  href: string;
  label: string;
  current?: boolean;
}

/** Page frame: top bar (brand, tool name, theme toggle, user), optional tabs, content, toast host. */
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
    /** Extra `<head>` content: the tool's own stylesheet and script, served by the tool. */
    head?: Child;
  }>
> = ({ title, tool, toolHref = '/', user, nav, wide, homeHref = 'https://cbxm.tools', head, children }) => (
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      <meta name="color-scheme" content="dark light" />
      <meta name="theme-color" content="#f3eee4" media="(prefers-color-scheme: light)" />
      <meta name="theme-color" content="#1b1916" media="(prefers-color-scheme: dark)" />
      <link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials" />
      <link rel="icon" href="/icon.svg" type="image/svg+xml" />
      <title>{tool ? `${title} · ${tool} · cbxm.tools` : `${title} · cbxm.tools`}</title>
      <link rel="stylesheet" href={assetUrl('ui.css')} />
      <script src={assetUrl('ui.js')}></script>
      {head}
    </head>
    <body>
      <header class="topbar">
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
        <button class="btn btn-ghost btn-icon btn-sm theme-toggle" type="button" data-theme-toggle data-key="t" aria-label="Theme: system (t)" data-mode="system"></button>
      </header>
      <main class={cx('page', wide && 'wide')}>
        {nav && <Tabs items={nav} />}
        {children}
      </main>
      <div class="toasts" data-toasts aria-live="polite"></div>
    </body>
  </html>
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

export const ListRow: FC<{ title: Child; meta?: Child; trailing?: Child; href?: string }> = ({ title, meta, trailing, href }) => {
  const body = (
    <>
      <div class="list-main">
        <div class="list-title">{title}</div>
        {meta && <div class="list-meta">{meta}</div>}
      </div>
      {trailing}
    </>
  );
  return href ? (
    <li>
      <a class="list-row" href={href}>
        {body}
      </a>
    </li>
  ) : (
    <li class="list-row">{body}</li>
  );
};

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
      <button class="btn btn-ghost btn-icon btn-sm" type="button" data-sheet-close aria-label="Close">
        ✕
      </button>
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
