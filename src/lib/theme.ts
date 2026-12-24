export const THEME_PREFERENCES = ['system', 'light', 'dark'] as const;
/** What the visitor chose; `system` follows prefers-color-scheme. */
export type ThemePreference = (typeof THEME_PREFERENCES)[number];
export type Theme = 'light' | 'dark';

/** Read by the inline script in index.html, which sets the first theme before React loads. */
export const THEME_STORAGE_KEY = 'eadroma-theme';

/** The toggle's cycle: system, light, dark, then system again. */
export function nextPreference(preference: ThemePreference): ThemePreference {
  const index = THEME_PREFERENCES.indexOf(preference);
  return THEME_PREFERENCES[(index + 1) % THEME_PREFERENCES.length];
}

export function resolveTheme(preference: ThemePreference, systemDark: boolean): Theme {
  if (preference === 'system') return systemDark ? 'dark' : 'light';
  return preference;
}

export function readPreference(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    // Storage blocked: follow the system.
  }
  return 'system';
}

export function storePreference(preference: ThemePreference) {
  try {
    // No key means system, as the inline script in index.html reads it.
    if (preference === 'system') window.localStorage.removeItem(THEME_STORAGE_KEY);
    else window.localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Storage blocked: the choice lasts until the tab closes.
  }
}
