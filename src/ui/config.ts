import type { Position } from '../app/runner';
import { shareLink } from '../app/share';
import { t } from '../i18n';
import { defaultTuning, mergeTuning, tuningFields, type Tuning } from '../tuning';

export interface ConfigPanelOptions {
  current(): { tuning: Tuning; seed: number; sample: number | null; position: Position };
  /** Starts a level with these settings; returns a message if they cannot be used. */
  apply(tuning: Tuning, seed: number): string | null;
}

export interface ConfigPanel {
  open(): void;
  isOpen(): boolean;
}

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = '',
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};

/** The settings of free play: the shape of the level, its constraints, and links to share it. */
export function createConfigPanel(options: ConfigPanelOptions): ConfigPanel {
  const panel = el('form', 'config-panel');
  panel.hidden = true;

  const inputs = new Map<string, HTMLInputElement | HTMLSelectElement>();
  const row = (label: string, input: HTMLInputElement | HTMLSelectElement, hint?: string): HTMLLabelElement => {
    const line = el('label', 'config-row');
    const caption = el('span', 'config-label', label);
    if (hint) caption.append(el('small', '', hint));
    line.append(caption, input);
    return line;
  };

  panel.append(el('h2', '', t.settings));

  const seed = el('input');
  seed.type = 'number';
  seed.step = '1';
  panel.append(row(t.levelSeed, seed));

  // The game being played, as links to paste anywhere: one for the level and settings, one that
  // also replays the picks made so far and stops at the same step.
  const link = el('input', 'config-link');
  link.type = 'text';
  link.readOnly = true;
  const copyLevel = el('button', '', t.copyLevel);
  copyLevel.type = 'button';
  const copyPosition = el('button', '', t.copyPosition);
  copyPosition.type = 'button';
  const share = el('div', 'config-share');
  share.append(link, copyLevel, copyPosition);
  panel.append(share);


  const names: Record<string, string> = t.choices;
  let group: string = '';
  for (const field of tuningFields) {
    if (field.group !== group) {
      group = field.group;
      panel.append(el('h3', '', t.groups[field.group]));
    }
    const text = t.fields[field.key];
    if (field.kind === 'choice') {
      // A list of names, each shown by its text.
      const select = el('select');
      for (const option of field.options) {
        const choice = el('option', '', names[option] ?? option);
        choice.value = option;
        select.append(choice);
      }
      inputs.set(field.key, select);
      panel.append(row(text.label, select, text.hint));
      continue;
    }
    const input = el('input');
    if (field.kind === 'toggle') {
      input.type = 'checkbox';
    } else {
      input.type = 'number';
      input.min = String(field.min);
      input.max = String(field.max);
      input.step = String(field.step);
    }
    inputs.set(field.key, input);
    panel.append(row(text.label, input, text.hint));
  }

  const error = el('p', 'config-error');
  const actions = el('div', 'config-actions');
  const apply = el('button', 'primary', t.apply);
  apply.type = 'submit';
  const defaults = el('button', '', t.defaults);
  defaults.type = 'button';
  const close = el('button', '', t.close);
  close.type = 'button';
  actions.append(apply, defaults, close);
  panel.append(error, actions, el('p', 'config-keys', t.keys));

  const fill = (tuning: Tuning): void => {
    for (const field of tuningFields) {
      const input = inputs.get(field.key);
      if (!input) continue;
      const value = tuning[field.key];
      if (typeof value === 'boolean' && input instanceof HTMLInputElement) input.checked = value;
      else input.value = String(value);
    }
  };
  let opened = false;
  const setOpen = (open: boolean): void => {
    opened = open;
    panel.hidden = !open;
    error.textContent = '';
    if (open) {
      const { tuning, seed: current } = options.current();
      fill(tuning);
      seed.value = String(current);
      link.value = '';
      copyLevel.textContent = t.copyLevel;
      copyPosition.textContent = t.copyPosition;
    }
  };

  const shareTo = (button: HTMLButtonElement, withPosition: boolean): void => {
    const { tuning, seed: current, sample, position } = options.current();
    link.value = shareLink(tuning, current, sample, withPosition ? position : undefined);
    // Without clipboard access the link is left selected, ready for a manual copy.
    link.select();
    navigator.clipboard?.writeText(link.value).then(
      () => (button.textContent = t.copied),
      () => (button.textContent = t.selectAndCopy),
    );
  };
  copyLevel.addEventListener('click', () => shareTo(copyLevel, false));
  copyPosition.addEventListener('click', () => shareTo(copyPosition, true));
  close.addEventListener('click', () => setOpen(false));
  defaults.addEventListener('click', () => fill(defaultTuning));
  panel.addEventListener('submit', (event) => {
    event.preventDefault();
    const values: Record<string, unknown> = {};
    for (const [key, input] of inputs)
      values[key] = input instanceof HTMLInputElement && input.type === 'checkbox' ? input.checked : input.value;
    const chosenSeed = Number(seed.value);
    const message = options.apply(
      mergeTuning(defaultTuning, values),
      Number.isInteger(chosenSeed) ? chosenSeed : options.current().seed,
    );
    if (message) error.textContent = message;
    else setOpen(false);
  });

  document.body.append(panel);
  return { open: () => setOpen(true), isOpen: () => opened };
}
