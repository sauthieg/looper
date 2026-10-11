const KEY = 'looper:save';

/** The player's campaign: the level to play next, and the best stars earned on each level won. */
export interface SaveData {
  stage: number;
  level: number;
  /** Best stars per level, keyed by stage and seed so a rebuilt level list starts clean. */
  stars: Record<string, number>;
}

const DEFAULT_SAVE: SaveData = { stage: 0, level: 0, stars: {} };

// localStorage can throw (private mode, blocked site data); the game must run without it.
export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<SaveData>) : {};
    const whole = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0;
    if (!whole(saved.stage) || !whole(saved.level)) return { ...DEFAULT_SAVE, stars: {} };
    const stars = typeof saved.stars === 'object' && saved.stars !== null ? saved.stars : {};
    return { stage: saved.stage, level: saved.level, stars: { ...stars } };
  } catch {
    return { ...DEFAULT_SAVE, stars: {} };
  }
}

export function writeSave(data: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // Progress is simply not persisted.
  }
}

const SETTINGS_KEY = 'looper:settings';

/** Game settings as last applied from the settings panel; validated by the caller. */
export function loadSettings(): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}');
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function saveSettings(settings: object): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Settings simply last for this page only.
  }
}
