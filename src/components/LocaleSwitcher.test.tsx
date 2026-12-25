// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@/i18n';
import Header from './Header';
import ThemeProvider from './ThemeProvider';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// The key i18next-browser-languagedetector caches to, as in the portfolio.
const KEY = 'i18nextLng';
let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(null, { status: 401 }))),
  );
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    await i18n.changeLanguage('en');
  });
  act(() => {
    root.render(
      <ThemeProvider>
        <Header />
      </ThemeProvider>,
    );
  });
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
  vi.unstubAllGlobals();
  vi.resetModules();
  window.localStorage.clear();
});

const button = () => container.querySelector<HTMLButtonElement>('header button');
const homeLabel = () => container.querySelector('a[href="/"]')?.getAttribute('aria-label');

async function click() {
  await act(async () => {
    button()?.click();
    await Promise.resolve();
  });
}

describe('LocaleSwitcher', () => {
  it('shows the other language, names the current one, and is 44 px', () => {
    expect(button()?.textContent).toBe('FR');
    expect(button()?.getAttribute('aria-label')).toBe('Language: English. Switch to French (FR).');
    expect(button()?.className).toMatch(/\bh-11\b/);
    expect(button()?.className).toMatch(/\bmin-w-11\b/);
  });

  it('switches the texts, <html lang> and localStorage, then back', async () => {
    await click();
    expect(i18n.resolvedLanguage).toBe('fr');
    expect(document.documentElement.lang).toBe('fr');
    expect(window.localStorage.getItem(KEY)).toBe('fr');
    expect(homeLabel()).toBe('eadroma.dev, accueil');
    expect(button()?.textContent).toBe('EN');
    expect(button()?.getAttribute('aria-label')).toBe('Langue : français. Passer en anglais (EN).');

    await click();
    expect(document.documentElement.lang).toBe('en');
    expect(window.localStorage.getItem(KEY)).toBe('en');
    expect(homeLabel()).toBe('eadroma.dev, home');
  });

  it('keeps the choice after a reload', async () => {
    await click();
    expect(window.localStorage.getItem(KEY)).toBe('fr');
    // Leave the page in English with French stored, then run i18n.ts again as a reload does:
    // the detector reads localStorage before the browser language (happy-dom says en-US).
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    window.localStorage.setItem(KEY, 'fr');
    vi.resetModules();
    const { default: reloaded } = await act(async () => import('@/i18n'));
    expect(reloaded.resolvedLanguage).toBe('fr');
    expect(document.documentElement.lang).toBe('fr');
  });
});
