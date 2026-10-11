const KEY = 'looper:save';

/** What the game remembers about the player. */
export interface SaveData {
  /** Best stars per campaign level won, by level key. */
  stars: Record<string, number>;
  muted: boolean;
}

// localStorage can throw (private mode, blocked site data); the game must run without it.
export function loadSave(): SaveData {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<SaveData>;
    const stars = typeof saved.stars === 'object' && saved.stars !== null ? { ...saved.stars } : {};
    return { stars, muted: saved.muted === true };
  } catch {
    return { stars: {}, muted: false };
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
