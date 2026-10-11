const KEY = 'looper:save';

export interface SaveData {
  level: number;
  /** Best (lowest) number of picks per level. */
  best: Record<number, number>;
}

const DEFAULT_SAVE: SaveData = { level: 1, best: {} };

// localStorage can throw (private mode, blocked site data); the game must run without it.
export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULT_SAVE, ...(JSON.parse(raw) as Partial<SaveData>) } : DEFAULT_SAVE;
  } catch {
    return DEFAULT_SAVE;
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
