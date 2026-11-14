import { STAGES_BEFORE_NAMES } from '../core/campaign';

const KEY = 'looper:save';

/** What the game remembers about the player. */
export interface SaveData {
  /** Best stars per campaign level won, by level key. */
  stars: Record<string, number>;
  muted: boolean;
  /** Whether the band plays along; the other sounds do not depend on it. */
  music: boolean;
}

/**
 * Stars used to be kept by the number of the stage, and are now kept by its name: an old save
 * is read with the numbers the stages had then.
 */
function byStageName(stars: Record<string, number>): Record<string, number> {
  return Object.fromEntries(
    Object.entries(stars).map(([key, earned]) => {
      const [stage = '', seed = ''] = key.split(':');
      const name = /^\d+$/.test(stage) ? STAGES_BEFORE_NAMES[Number(stage)] : undefined;
      return [name ? `${name}:${seed}` : key, earned];
    }),
  );
}

// localStorage can throw (private mode, blocked site data); the game must run without it.
export function loadSave(): SaveData {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<SaveData>;
    const stars = typeof saved.stars === 'object' && saved.stars !== null ? { ...saved.stars } : {};
    return { stars: byStageName(stars), muted: saved.muted === true, music: saved.music !== false };
  } catch {
    return { stars: {}, muted: false, music: true };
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
