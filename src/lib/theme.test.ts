// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import {
  THEME_STORAGE_KEY,
  nextPreference,
  readPreference,
  resolveTheme,
  storePreference,
} from './theme';

afterEach(() => {
  window.localStorage.clear();
});

describe('theme', () => {
  it('cycles system, light, dark', () => {
    expect(nextPreference('system')).toBe('light');
    expect(nextPreference('light')).toBe('dark');
    expect(nextPreference('dark')).toBe('system');
  });

  it('resolves system from the OS', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });

  it('stores light and dark, and removes the key for system', () => {
    storePreference('dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(readPreference()).toBe('dark');
    storePreference('system');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(readPreference()).toBe('system');
  });

  it('ignores a value the inline script would ignore', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'blue');
    expect(readPreference()).toBe('system');
  });
});
