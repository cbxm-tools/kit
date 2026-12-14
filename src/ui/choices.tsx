import type { FC } from 'hono/jsx';
import { Icon } from './icons.tsx';

/** The shared palettes, in picker order. The colors live in `assets/ui.css`; `assets/ui.js` holds their page backgrounds. */
export const PALETTES = [
  { name: 'paper', label: 'Paper' },
  { name: 'walnut', label: 'Walnut' },
  { name: 'saddle', label: 'Saddle' },
  { name: 'rust', label: 'Rust' },
  { name: 'olive', label: 'Olive' },
  { name: 'indigo', label: 'Indigo' },
  { name: 'oxblood', label: 'Oxblood' },
] as const;

export type PaletteName = (typeof PALETTES)[number]['name'];

export interface ChoiceOption {
  value: string;
  label: string;
}

/** Few exclusive options as a segmented control: native radios, so arrow keys and forms work. The chosen one is inverted and carries a check. */
export const ChoiceGroup: FC<{ legend: string; name: string; options: ChoiceOption[]; value?: string }> = ({ legend, name, options, value }) => (
  <fieldset class="choice-set">
    <legend>{legend}</legend>
    <div class="choice">
      {options.map((o) => (
        <label class="choice-opt">
          <input class="sr-only" type="radio" name={name} value={o.value} checked={o.value === value} />
          <Icon name="check" size={16} class="choice-check" />
          <span>{o.label}</span>
        </label>
      ))}
    </div>
  </fieldset>
);

/**
 * Palette and appearance (system, light, dark), saved independently in the browser and applied before first paint.
 * The Shell puts one in its Appearance sheet; place another anywhere for a settings page.
 * `assets/ui.js` fills in the saved state and listens for changes.
 */
export const AppearancePicker: FC = () => (
  <form class="appearance" data-appearance>
    <fieldset class="choice-set">
      <legend>Palette</legend>
      <div class="palette-grid">
        {PALETTES.map((p) => (
          <label class="palette-opt">
            <input class="sr-only" type="radio" name="palette" value={p.name} />
            <span class="swatch-mini" data-palette={p.name} aria-hidden="true">
              <i></i>
              <span>
                <b></b>
                <u></u>
              </span>
            </span>
            <span class="palette-name">
              <Icon name="check" size={16} class="palette-check" />
              {p.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
    <ChoiceGroup
      legend="Appearance"
      name="appearance"
      value="system"
      options={[
        { value: 'system', label: 'System' },
        { value: 'light', label: 'Light' },
        { value: 'dark', label: 'Dark' },
      ]}
    />
    <button class="btn btn-ghost" type="button" data-appearance-reset>
      Reset to the app's defaults
    </button>
  </form>
);
