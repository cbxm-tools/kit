# Notebook design system

For anyone (human or agent) building a tool's web UI on `@cbxm-tools/kit/ui`. Read this before writing markup or CSS. The Android kit has the same palettes and roles.

See it running: `bun run example` serves a field-guide page at <http://localhost:3100> (`examples/field-guide/`, dev only, not in the package). It uses only kit exports.

## Principles

- **Function first.** Dense, scannable, useful on a phone with one thumb. Name the page, state its situation in one line, then give the groups.
- **Attention in order of what someone needs to do.** One filled accent control per view, for the frequent action. Everything else is outline or plain.
- **Row actions on the trailing edge, selection and completion on the leading edge.**
- **Group, don't box.** A group is a serif heading with a quiet count, a solid rule under it, dashed rules between peers. No cards around lists, no stationery, no grain, no faux OS.
- **Captions on navigation.** A familiar icon may stand alone; an unfamiliar one gets words. Every icon button has an accessible name saying what it does and to which item ("Delete Buy milk"). Confirmations use explicit verbs.
- **Say it once.** Omit what the group heading already says from its rows. State is never color alone: a check, a flag, a word, a shape or a ring goes with it. Late and destructive use danger ink *and* a word or glyph.
- **Empty and full both work.** Test long names, large text, narrow width, the keyboard open, dark mode, and a screen reader.
- **No filler.** No illustration that does not carry information. No chart unless the data wants one.

## Typography

- Headings and content (`h1`–`h3`, `.prose`, row titles): **Source Serif 4**, regular and italic only, so never set a bold weight on it. Italic for the one-line subtitle and Latin or foreign terms.
- Controls and labels: **Plex Sans**. Data, counts, times, metadata: **Plex Mono**.
- Roles are `--serif`, `--font`, `--mono`. Source Serif 4 is bundled under the SIL OFL (`assets/OFL-source-serif-4.txt`).

## Palettes and appearance

Palette and appearance are two independent choices, each remembered per tool (browser origin) and applied before first paint (`ui.js` runs blocking in `<head>`).

| palette | character |
|---|---|
| `paper` (default) | warm paper, rust accent |
| `walnut` | brown band, rust accent |
| `saddle` | tan, gold accent in dark |
| `rust` | orange-red band |
| `olive` | green band |
| `indigo` | blue band, cooler paper |
| `oxblood` | wine band |

- A tool picks its default with `<Shell palette="olive">`. The user's choice (Appearance button in the top bar, or `<AppearancePicker />` on a settings page) wins and can be reset to the app's default. Appearance is System (default), Light or Dark; the system setting is followed until the user picks.
- Each palette is five colors per mode (background, ink, accent, band, on-band) in `assets/ui.css`; the page backgrounds also live in `assets/ui.js` for the browser toolbar color. Everything else is derived, so every palette gets the same contrast: `--text-2` and `--text-3` ≥ 4.5:1 on the background and inset, accent ≥ 6:1 on the background (checked for all 14 combinations), accent-fg on accent ≥ 6:1.
- Roles to style with: `--bg` page, `--surface` raised (inputs, sheets), `--surface-2` inset (tracks, wells), `--selected`, `--hover`, `--text` / `--text-2` / `--text-3` (primary, secondary, quiet), `--border` / `--border-strong` / `--field-border`, `--accent` / `--accent-strong` / `--accent-fg` / `--accent-soft`, `--band` / `--on-band`, and status `--danger` / `--ok` / `--warn` (+ `-soft`). Never hard-code a color; a hard-coded one will be wrong in some palette.
- To add a palette: add its row to the palette blocks in `ui.css`, to `PALETTES` in `src/ui/choices.tsx` and `ui.js`, to the table above, and to the Android kit. Run the contrast check (every role pair above) before shipping.

## Components (`@cbxm-tools/kit/ui`)

| need | use |
|---|---|
| page frame | `Shell` (`palette`, `band`, `nav`, `wide`); top bar with Appearance, toasts, sheet host |
| the page's name and state | `PageHead`, or `Band` (`title`, `kicker`, `meta`, `actions`) passed as `Shell band` |
| a group of rows | `ListGroup` (`title`, `count`, `actions`) over `List` |
| a row | `ListRow`: `leading` (select/complete), `title`, `meta` (mono line), `aside` (mono fact), `trailing` (actions), `current` |
| icon controls | `IconAction` (`name`, `label`, `primary`, `danger`, `pressed`, `expanded`, `href`), `Icon`, `IconField` |
| the next action, in thumb reach | `ActionBar` with `BarAction`s (captioned), or a form with an `Input` and a primary `BarAction` |
| few exclusive options | `ChoiceGroup` (segmented radios; checked is inverted and has a check) |
| palette + appearance | `AppearancePicker` (already in the Shell's Appearance sheet) |
| forms | `Field`, `Input`, `Textarea`, `Select`, `Button` |
| overlays and messages | `Sheet` (open with `data-sheet-open`), `Toast`/`cbxmTools.toast()`, `EmptyState`, `Badge`, `Stat`, `Table`, `Tabs` |
| values along an axis | `RangeStrip` |
| illustrated detail | `AnnotatedFigure` |

```tsx
<Shell title="Tasks" tool="tasks" palette="indigo" band={<Band title="Tasks" meta="3 open · 1 late" />}>
  <ListGroup title="Today" count={3}>
    <List>
      <ListRow
        leading={<IconAction name={done ? 'circle-check' : 'circle'} label={`Complete ${t.title}`} pressed={done} />}
        title={t.title}
        meta={<span class="list-meta-late">Late · 2 days</span>}
        aside="9:00"
        trailing={<IconAction name="more" label={`More for ${t.title}`} />}
      />
    </List>
  </ListGroup>
  <ActionBar label="Add a task">
    <form method="post" action="/items">
      <Input name="title" aria-label="New task" placeholder="Add a task" required />
      <BarAction name="add" label="Add" type="submit" primary />
    </form>
  </ActionBar>
</Shell>
```

Icons are 24-unit line drawings with 1.8 round strokes, drawn at 20–24 for actions and 15–16 for metadata. Use one glyph for one meaning everywhere (row, picker, metadata). Add glyphs to `src/ui/icons.tsx` in the same style; keep unlabeled icons `aria-hidden`.

## Density and targets

Every interactive control is **44px** (`--target`) on both axes, whatever its drawing. The one exception is `Button size="sm"` at 36px for a second control inside a dense row, with 8px between neighbours. Rows are ≥ 56px. Text is 15px, row titles 17px serif, mono metadata 12px. Density comes from fewer words and tighter grouping, not smaller targets. The action bar sits above the keyboard and the home indicator (`interactive-widget=resizes-content`, `env(safe-area-inset-bottom)`).

## Data and illustration

**`RangeStrip`**: when something holds along an ordered axis (seasons on a year, hours on a day). `ticks` are the short axis labels, `names` their spoken forms, each row has `spans` with `from`/`to` in tick units (a span whose `to` is less than `from` wraps), `tone` and `kind` (`solid`, `partial`, `outline`: the shape means something without color). Every row is also written out for screen readers. Pass `now` for a marker.

**`AnnotatedFigure`**: a hand-drawn plate where each fact has a numbered pin and the same fact as a real button in a list below (the accessible path; the pins are a pointer shortcut). Give `title`, a real `desc` of what the picture shows, and `notes` with pin positions in the art's coordinates. Rules for the art, which is your own SVG as `children`:

- Draw it by hand (or with code you wrote) as vector. No generated imagery, no raster dependency.
- Verify the subject against a real reference before you draw it; write only facts you can stand behind.
- Ink is `currentColor` and follows the palette. Use fixed colors only where color is the fact (a petal's yellow, a root's brown) and check they read on light and dark.
- Keep the viewBox about 360 units wide so a pin's 48-unit hit area stays ≥ 44px on a phone. Add a Plex Mono label for anything the notes do not already name.
- Domain content stays in your tool. The kit holds none: see `examples/field-guide/`.

## Rules the CSP imposes

No inline styles, scripts or event handlers. Style with kit classes; per-instance geometry belongs in SVG attributes (`x`, `width`, `transform`), which the CSP allows. Client behavior is `assets/ui.js` (the one shared script) or a file your tool serves.

## Migrating from 0.3

- Palette styles use CSS `light-dark()`. Target browsers with that feature.
- With `ListRow href`, keep title and metadata non-interactive. Put independent controls in leading or trailing slots.
- When a span’s shape or tone carries meaning, give it a spoken `label`, such as “peak” or “occasional”.

- Existing component names and props remain available. `Button`, `List`, `ListRow`, `Card`, `Sheet`, `Stat`, `Tabs`, `Table`, class names and tokens are unchanged.
- Look changes you get for free: serif headings and row titles, 44px buttons and inputs, accent-filled `variant="primary"` (it was solid ink), new dark values, the Appearance button in the top bar in place of the theme cycle (`t` now opens it).
- Anything hard-coded to the old colors (`#b14f25`, `#f3eee4`, `#1b1916`) should move to tokens.
- `data-theme-toggle` buttons you render yourself still cycle system → opposite → current scheme.
- The theme-color `<meta>` pair and the manifest's colors stay Paper's; the page updates the meta when the user changes palette.
