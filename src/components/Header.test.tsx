// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@/i18n';
import Footer from './Footer';
import Header from './Header';
import ThemeProvider from './ThemeProvider';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  // No api/ in tests: /api/me answers 401, as for any visitor.
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(null, { status: 401 }))),
  );
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  document.documentElement.className = '';
});

async function render(lng: 'fr' | 'en') {
  await act(async () => {
    await i18n.changeLanguage(lng);
  });
  act(() => {
    root.render(
      <ThemeProvider>
        <Header />
        <Footer />
      </ThemeProvider>,
    );
  });
}

const byText = (text: string) =>
  [...container.querySelectorAll('a, button')].find((el) => el.textContent === text);
// The language switch comes first, then the theme toggle.
const headerButton = (index: number): HTMLButtonElement | undefined =>
  container.querySelectorAll<HTMLButtonElement>('header button')[index];
const localeButton = () => headerButton(0);
const themeButton = () => headerButton(1);

describe('Header', () => {
  it('renders in French', async () => {
    await render('fr');
    expect(document.documentElement.lang).toBe('fr');
    expect(container.querySelector('a[href="/"]')?.getAttribute('aria-label')).toBe(
      'eadroma.dev, accueil',
    );
    expect(byText('Portfolio')?.getAttribute('href')).toBe('https://portfolio.eadroma.dev/');
    expect(themeButton()?.getAttribute('aria-label')).toBe(
      'Thème : système. Passer au thème clair.',
    );
    expect(byText('Code source')?.getAttribute('href')).toBe(
      'https://github.com/Eadroma/eadroma-dev',
    );
  });

  it('renders in English', async () => {
    await render('en');
    expect(document.documentElement.lang).toBe('en');
    expect(container.querySelector('a[href="/"]')?.getAttribute('aria-label')).toBe(
      'eadroma.dev, home',
    );
    expect(themeButton()?.getAttribute('aria-label')).toBe(
      'Theme: system. Switch to the light theme.',
    );
    expect(byText('Source code')).toBeDefined();
  });

  it('cycles the theme and sets it on <html>', async () => {
    await render('en');
    const click = () => {
      act(() => {
        themeButton()?.click();
      });
    };
    click();
    expect(document.documentElement.classList.contains('light')).toBe(true);
    expect(window.localStorage.getItem('eadroma-theme')).toBe('light');
    click();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(themeButton()?.getAttribute('aria-label')).toBe(
      'Theme: dark. Switch to the system theme.',
    );
    click();
    expect(window.localStorage.getItem('eadroma-theme')).toBeNull();
  });

  it('ends with the language, the theme toggle, then « Connexion »', async () => {
    await render('fr');
    await act(async () => {
      await Promise.resolve();
    });
    const header = container.querySelector('header > div');
    expect(header?.querySelectorAll('button')).toHaveLength(2);
    const signIn = header?.lastElementChild?.querySelector('a');
    expect(signIn?.textContent).toBe('Connexion');
    expect(signIn?.getAttribute('href')).toBe('/api/auth/login');
    expect(header?.lastElementChild?.previousElementSibling).toBe(themeButton());
    expect(themeButton()?.previousElementSibling).toBe(localeButton());
  });
});
