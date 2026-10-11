import { defaultTuning, mergeTuning, tuningFields, type Tuning } from '../tuning';

/** A pick, and the simulation step it was made at: enough, with the level, to replay a game exactly. */
export interface Move {
  tick: number;
  container: number;
  count: number;
}

/** Where a game stands: the steps simulated so far and the picks made on the way. */
export interface Position {
  ticks: number;
  moves: Move[];
}

export interface ConfigPanelOptions {
  current(): { tuning: Tuning; seed: number; sample: number | null; position: Position };
  /** Starts a level with these settings; returns a message if they cannot be used. */
  apply(tuning: Tuning, seed: number): string | null;
  /** The campaign as it stands: a line per stage, in order, and the player's total. */
  campaignInfo(): { stages: string[]; total: string };
  /** Plays the campaign: from the first level of a stage, or where the player left it if null. */
  campaign(stage: number | null): void;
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

/**
 * Address of the page with the level and every setting spelled out as URL parameters, and
 * optionally the position reached: opening it replays the picks and stops at the same step.
 */
export function shareLink(tuning: Tuning, seed: number, sample: number | null, position?: Position): string {
  const params = new URLSearchParams(sample === null ? { seed: String(seed) } : { sample: String(sample) });
  if (position) {
    params.set('at', String(position.ticks));
    params.set('replay', position.moves.map((m) => `${m.tick}.${m.container}.${m.count}`).join('_'));
  }
  for (const field of tuningFields) {
    const value = tuning[field.key];
    params.set(field.key, typeof value === 'boolean' ? (value ? '1' : '0') : String(value));
  }
  return `${location.origin}${location.pathname}?${params}`;
}

/** Reads back the position carried by a link made with `shareLink`, if any. */
export function readPosition(params: URLSearchParams): Position | null {
  const ticks = Number(params.get('at') ?? NaN);
  if (!Number.isInteger(ticks) || ticks < 0) return null;
  const moves = (params.get('replay') ?? '')
    .split('_')
    .map((entry) => entry.split('.').map(Number))
    .filter((parts) => parts.length === 3 && parts.every(Number.isInteger))
    .map(([tick = 0, container = 0, count = 0]) => ({ tick, container, count }));
  return { ticks, moves };
}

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

  // Campaign: resume it, or start again from any stage.
  panel.append(el('h3', '', 'Campaign'));
  const stage = el('select');
  const play = el('button', '', 'Play');
  play.type = 'button';
  const campaignRow = el('div', 'config-share');
  campaignRow.append(stage, play);
  const total = el('p', 'config-keys');
  panel.append(campaignRow, total, el('h3', '', 'Free play'));
  const seed = el('input');
  seed.type = 'number';
  seed.step = '1';
  panel.append(row('Level seed', seed));

  // The game being played, as links to paste anywhere: one for the level and settings, one that
  // also replays the picks made so far and stops at the same step.
  const link = el('input', 'config-link');
  link.type = 'text';
  link.readOnly = true;
  const copyLevel = el('button', '', 'Copy level');
  copyLevel.type = 'button';
  const copyPosition = el('button', '', 'Copy position');
  copyPosition.type = 'button';
  const share = el('div', 'config-share');
  share.append(link, copyLevel, copyPosition);
  panel.append(share);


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
      const info = options.campaignInfo();
      stage.replaceChildren(new Option('Continue where I left off', ''));
      info.stages.forEach((name, i) => stage.append(new Option(`Stage ${i + 1}: ${name}`, String(i))));
      total.textContent = info.total;
      const { tuning, seed: current } = options.current();
      fill(tuning);
      seed.value = String(current);
      link.value = '';
      copyLevel.textContent = 'Copy level';
      copyPosition.textContent = 'Copy position';
    }
  };

  const shareTo = (button: HTMLButtonElement, withPosition: boolean): void => {
    const { tuning, seed: current, sample, position } = options.current();
    link.value = shareLink(tuning, current, sample, withPosition ? position : undefined);
    // Without clipboard access the link is left selected, ready for a manual copy.
    link.select();
    navigator.clipboard?.writeText(link.value).then(
      () => (button.textContent = 'Copied'),
      () => (button.textContent = 'Select and copy'),
    );
  };
  copyLevel.addEventListener('click', () => shareTo(copyLevel, false));
  copyPosition.addEventListener('click', () => shareTo(copyPosition, true));
  toggle.addEventListener('click', () => setOpen(!opened));
  close.addEventListener('click', () => setOpen(false));
  defaults.addEventListener('click', () => fill(defaultTuning));
  play.addEventListener('click', () => {
    options.campaign(stage.value === '' ? null : Number(stage.value));
    setOpen(false);
  });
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
