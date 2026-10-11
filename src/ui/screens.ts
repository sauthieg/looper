import { t } from '../i18n';

/** A button on a screen. */
export interface Action {
  label: string;
  /** The one the player most likely wants. */
  primary?: boolean;
  run(): void;
}

export interface LevelTile {
  number: number;
  /** Best stars earned, 0 if never won. */
  stars: number;
  open: boolean;
  play(): void;
}

export interface StageRow {
  title: string;
  stars: string;
  /** Why the stage is closed; null when it is open. */
  locked: string | null;
  levels: LevelTile[];
}

/** What fills the screen over the board. */
export type View =
  | { kind: 'home'; continueLabel: string; stars: string; onContinue(): void; onLevels(): void; onFreePlay(): void }
  | { kind: 'levels'; stages: StageRow[]; onBack(): void }
  /** A title, a few words, optionally stars, and buttons: stage introductions, the end of a level, the pause menu. */
  | { kind: 'message'; title: string; text?: string; stars?: number; actions: Action[] };

/** What the bar above the board shows. */
export interface BarInfo {
  title: string;
  picks: string;
  belt: string;
  /** Extra line for free play: the difficulty rating. */
  detail: string;
  /** Whether the settings of free play are within reach. */
  lab: boolean;
}

export interface ScreenHandlers {
  onMenu(): void;
  onRestart(): void;
  onLab(): void;
  onSoundToggle(): void;
  isSoundOn(): boolean;
  /** Called on every button press, for the click sound. */
  onPress(): void;
}

export interface Screens {
  setBar(info: BarInfo): void;
  show(view: View): void;
  hide(): void;
  isOpen(): boolean;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};

const STAR = '★';

/** Three stars, the earned ones lit. */
function starRow(earned: number, className: string): HTMLElement {
  const row = el('span', className);
  for (let i = 0; i < 3; i++) row.append(el('span', i < earned ? 'star lit' : 'star', STAR));
  return row;
}

/** The bar above the board and the screens over it, as plain DOM. */
export function createScreens(handlers: ScreenHandlers): Screens {
  const button = (label: string, className: string, run: () => void): HTMLButtonElement => {
    const node = el('button', className, label);
    node.type = 'button';
    node.addEventListener('click', () => {
      handlers.onPress();
      run();
    });
    return node;
  };

  // --- Bar ---
  const bar = el('header', 'bar');
  const title = el('span', 'bar-title');
  const detail = el('span', 'bar-detail');
  const picks = el('span', 'bar-figure');
  const belt = el('span', 'bar-figure');
  // Symbols keep the bar short enough for a phone; the words are there for screen readers and tooltips.
  const icon = (symbol: string, name: string, run: () => void): HTMLButtonElement => {
    const node = button(symbol, 'bar-button', run);
    node.title = name;
    node.setAttribute('aria-label', name);
    return node;
  };
  const lab = icon('\u2699', t.settings, handlers.onLab);
  const menu = icon('\u2630', t.menu, handlers.onMenu);
  const restart = icon('\u21bb', t.restart, handlers.onRestart);
  const names = el('div', 'bar-names');
  names.append(title, detail);
  bar.append(menu, names, picks, belt, lab, restart);

  // --- Screens ---
  const overlay = el('div', 'screen');
  overlay.hidden = true;
  let open = false;
  document.body.append(bar, overlay);

  const soundButton = (): HTMLButtonElement => {
    const node = button(handlers.isSoundOn() ? t.soundOn : t.soundOff, 'quiet', () => {
      handlers.onSoundToggle();
      node.textContent = handlers.isSoundOn() ? t.soundOn : t.soundOff;
    });
    return node;
  };

  const render = (view: View): HTMLElement[] => {
    if (view.kind === 'home') {
      const actions = el('div', 'screen-actions');
      actions.append(
        button(view.continueLabel, 'primary', view.onContinue),
        button(t.levels, '', view.onLevels),
        button(t.freePlay, '', view.onFreePlay),
        soundButton(),
      );
      return [el('h1', 'logo', 'Looper'), el('p', 'tagline', t.tagline), actions, el('p', 'note', view.stars)];
    }

    if (view.kind === 'levels') {
      const list = el('div', 'stages');
      for (const stage of view.stages) {
        const row = el('section', stage.locked ? 'stage closed' : 'stage');
        const head = el('div', 'stage-head');
        head.append(el('h3', '', stage.title), el('span', 'note', stage.locked ?? stage.stars));
        const tiles = el('div', 'tiles');
        for (const level of stage.levels) {
          const tile = button(String(level.number), 'tile', level.play);
          tile.disabled = !level.open;
          tile.append(starRow(level.stars, 'tile-stars'));
          tiles.append(tile);
        }
        row.append(head, tiles);
        list.append(row);
      }
      const top = el('div', 'screen-top');
      top.append(button(t.home, '', view.onBack), el('h2', '', t.levels));
      return [top, list];
    }

    const parts: HTMLElement[] = [el('h2', 'message-title', view.title)];
    if (view.stars !== undefined) parts.push(starRow(view.stars, 'big-stars'));
    if (view.text) parts.push(el('p', 'message-text', view.text));
    const actions = el('div', 'screen-actions');
    for (const action of view.actions) actions.append(button(action.label, action.primary ? 'primary' : '', action.run));
    parts.push(actions);
    return parts;
  };

  let shown: BarInfo | null = null;
  return {
    setBar(info) {
      // Called every frame: only touch the page when something changed.
      if (shown && (Object.keys(info) as (keyof BarInfo)[]).every((key) => shown?.[key] === info[key])) return;
      shown = { ...info };
      title.textContent = info.title;
      detail.textContent = info.detail;
      detail.hidden = info.detail === '';
      picks.textContent = info.picks;
      belt.textContent = info.belt;
      lab.hidden = !info.lab;
    },
    show(view) {
      overlay.className = `screen ${view.kind}`;
      overlay.replaceChildren(...render(view));
      overlay.hidden = false;
      overlay.scrollTop = 0;
      open = true;
    },
    hide() {
      overlay.hidden = true;
      open = false;
    },
    isOpen: () => open,
  };
}
