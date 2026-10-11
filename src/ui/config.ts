import { defaultTuning, mergeTuning, tuningFields, type Tuning } from '../tuning';

export interface ConfigPanelOptions {
  current(): { tuning: Tuning; seed: number };
  /** Starts a level with these settings; returns a message if they cannot be used. */
  apply(tuning: Tuning, seed: number): string | null;
}

export interface ConfigPanel {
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

/** Settings button and panel, as plain DOM over the canvas. */
export function createConfigPanel(options: ConfigPanelOptions): ConfigPanel {
  const toggle = el('button', 'config-toggle', 'Settings');
  toggle.type = 'button';
  const panel = el('form', 'config-panel');
  panel.hidden = true;

  const inputs = new Map<string, HTMLInputElement>();
  const row = (label: string, input: HTMLInputElement, hint?: string): HTMLLabelElement => {
    const line = el('label', 'config-row');
    const caption = el('span', 'config-label', label);
    if (hint) caption.append(el('small', '', hint));
    line.append(caption, input);
    return line;
  };

  panel.append(el('h2', '', 'Settings'));
  const seed = el('input');
  seed.type = 'number';
  seed.step = '1';
  panel.append(row('Level seed', seed));

  let group = '';
  for (const field of tuningFields) {
    if (field.group !== group) {
      group = field.group;
      panel.append(el('h3', '', group));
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
    panel.append(row(field.label, input, field.hint));
  }

  const error = el('p', 'config-error');
  const actions = el('div', 'config-actions');
  const apply = el('button', 'primary', 'Apply and restart');
  apply.type = 'submit';
  const defaults = el('button', '', 'Defaults');
  defaults.type = 'button';
  const close = el('button', '', 'Close');
  close.type = 'button';
  actions.append(apply, defaults, close);
  panel.append(error, actions, el('p', 'config-keys', 'Keys: R restart, N next level, B previous, Space pause, +/- speed'));

  const fill = (tuning: Tuning): void => {
    for (const field of tuningFields) {
      const input = inputs.get(field.key);
      if (!input) continue;
      const value = tuning[field.key];
      if (typeof value === 'boolean') input.checked = value;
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
    }
  };

  toggle.addEventListener('click', () => setOpen(!opened));
  close.addEventListener('click', () => setOpen(false));
  defaults.addEventListener('click', () => fill(defaultTuning));
  panel.addEventListener('submit', (event) => {
    event.preventDefault();
    const values: Record<string, unknown> = {};
    for (const [key, input] of inputs) values[key] = input.type === 'checkbox' ? input.checked : input.value;
    const chosenSeed = Number(seed.value);
    const message = options.apply(
      mergeTuning(defaultTuning, values),
      Number.isInteger(chosenSeed) ? chosenSeed : options.current().seed,
    );
    if (message) error.textContent = message;
    else setOpen(false);
  });

  document.body.append(toggle, panel);
  return { isOpen: () => opened };
}
