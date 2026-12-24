// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import Footer from './Footer';
import Header from './Header';
import ThemeProvider from './ThemeProvider';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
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
const themeButton = () =>
  container.querySelector<HTMLButtonElement>('header button:not([aria-disabled])');

describe('Header', () => {
  it('renders in French', async () => {
    await render('fr');
    expect(document.documentElement.lang).toBe('fr');
    expect(container.querySelector('a[href="/"]')?.getAttribute('aria-label')).toBe(
      'eadroma.dev, accueil',
    );
    expect(byText('Portfolio')?.getAttribute('href')).toBe('https://portfolio.eadroma.dev/');
    expect(byText('Connexion')?.getAttribute('aria-disabled')).toBe('true');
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
    expect(byText('Sign in')?.getAttribute('aria-disabled')).toBe('true');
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

  it('gives the sign-in placeholder no action', async () => {
    await render('fr');
    const login = byText('Connexion') as HTMLButtonElement;
    expect(login.onclick).toBeNull();
    expect(document.getElementById(login.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      'La connexion arrive bientôt.',
    );
  });
});
