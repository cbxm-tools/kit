import type { Child, FC, PropsWithChildren } from 'hono/jsx';

export interface RangeSpan {
  /** Start on the axis, in ticks: 0 is the left edge of the first tick, 3.5 the middle of the fourth. */
  from: number;
  /** Spoken meaning of the shape or tone, such as "peak" or "occasional". */
  label?: string;
  /** End on the axis. Smaller than `from` means the span wraps past the end (Nov–Feb on a year). */
  to: number;
  tone?: 'accent' | 'ok' | 'warn' | 'danger' | 'ink';
  /** `solid` is full height, `partial` a lower bar, `outline` an empty box: the shape carries meaning without color. */
  kind?: 'solid' | 'partial' | 'outline';
}

export interface RangeRow {
  label: string;
  /** A short mono line under the label: "Apr–Oct". */
  note?: string;
  spans: RangeSpan[];
}

const BAR: Record<NonNullable<RangeSpan['kind']>, [number, number]> = {
  solid: [0.12, 0.76],
  partial: [0.5, 0.38],
  outline: [0.12, 0.76],
};

function spanText(span: RangeSpan, names: string[]): string {
  const first = names[Math.min(Math.floor(span.from), names.length - 1)];
  const last = names[Math.min(Math.max(Math.ceil(span.to) - 1, 0), names.length - 1)];
  const range = first === last ? first! : `${first} to ${last}`;
  return span.label ? `${range} (${span.label})` : range;
}

/**
 * When something holds along an ordered axis: seasons on a year, hours on a day, versions on a timeline.
 * Rows share the axis; each row's spans are drawn as bars and also written out for screen readers.
 * `ticks` are the short axis labels ("J F M…"), `names` their spoken forms ("January…"), `now` an optional marker.
 */
export const RangeStrip: FC<{ label: string; ticks: string[]; names?: string[]; rows: RangeRow[]; now?: number }> = ({ label, ticks, names = ticks, rows, now }) => {
  const n = ticks.length;
  const grid = Array.from({ length: n - 1 }, (_, i) => `M${i + 1} 0V1`).join('');
  const nowTick = now === undefined ? -1 : Math.min(Math.floor(now), n - 1);
  return (
    <div class="range" role="group" aria-label={label}>
      <div class="range-axis" aria-hidden="true">
        {ticks.map((t, i) => (
          <span aria-current={i === nowTick ? 'true' : undefined}>{t}</span>
        ))}
      </div>
      {rows.map((row) => {
        const text = row.spans.length ? row.spans.map((s) => spanText(s, names)).join(', ') : 'never';
        return (
          <>
            <div class="range-label">
              <span>
                {row.label}
                <span class="sr-only">: {text}</span>
              </span>
              {row.note && <small aria-hidden="true">{row.note}</small>}
            </div>
            <svg class="range-track" viewBox={`0 0 ${n} 1`} preserveAspectRatio="none" aria-hidden="true">
              <path class="range-ticks" d={grid} />
              {row.spans.flatMap((s) => {
                const [y, h] = BAR[s.kind ?? 'solid'];
                const cls = `range-bar range-${s.tone === undefined || s.tone === 'accent' ? 'accent' : s.tone}${s.kind === 'outline' ? ' range-bar-outline' : ''}`;
                const parts = s.from <= s.to ? [[s.from, s.to]] : [[s.from, n], [0, s.to]];
                return parts.map(([a, b]) => <rect class={cls} x={a} y={y} width={b! - a!} height={h} />);
              })}
              {now !== undefined && <path class="range-now" d={`M${now} 0V1`} />}
            </svg>
          </>
        );
      })}
    </div>
  );
};

export interface Note {
  id: string;
  /** Pin position in the art's own coordinates. */
  x: number;
  y: number;
  title: string;
  text: Child;
}

/**
 * A hand-drawn plate with numbered pins and the same notes as a list of real buttons (the accessible path;
 * the pins are a pointer shortcut). `children` is the art: SVG elements, drawn in `currentColor` for ink and
 * fixed colors only where color is the fact (a petal's yellow). Keep the viewBox ≤ ~360 units wide so a
 * pin's 48-unit hit area stays ≥ 44px on a phone. `desc` says what the picture shows; the notes say the rest.
 */
export const AnnotatedFigure: FC<PropsWithChildren<{ id: string; title: string; desc: string; viewBox?: string; notes: Note[]; open?: string }>> = ({
  id,
  title,
  desc,
  viewBox = '0 0 360 360',
  notes,
  open,
  children,
}) => (
  <figure class="annotated" data-annotated>
    <svg class="annotated-art" viewBox={viewBox} role="img" aria-labelledby={`${id}-title ${id}-desc`}>
      <title id={`${id}-title`}>{title}</title>
      <desc id={`${id}-desc`}>{desc}</desc>
      {children}
      <g aria-hidden="true">
        {notes.map((note, i) => (
          <g class="pin" data-note-pin={note.id} data-active={note.id === open ? '' : undefined} transform={`translate(${note.x} ${note.y})`}>
            <circle class="pin-hit" r="24" />
            <circle class="pin-ring" r="17" />
            <circle class="pin-dot" r="12" />
            <text class="pin-num">{i + 1}</text>
          </g>
        ))}
      </g>
    </svg>
    <ol class="annotated-key">
      {notes.map((note, i) => (
        <li>
          <button class="note" type="button" data-note-button={note.id} aria-expanded={note.id === open ? 'true' : 'false'} aria-controls={`${id}-${note.id}`}>
            <span class="note-num">{i + 1}</span>
            <span>{note.title}</span>
          </button>
          <div class="note-text" id={`${id}-${note.id}`}>
            {note.text}
          </div>
        </li>
      ))}
    </ol>
  </figure>
);
