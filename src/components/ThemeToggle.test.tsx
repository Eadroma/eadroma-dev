// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import ThemeProvider from './ThemeProvider';
import ThemeToggle from './ThemeToggle';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;

// The two tags of index.html.
function addMetas() {
  document.head.insertAdjacentHTML(
    'beforeend',
    '<meta name="theme-color" content="#f2f3f5" media="(prefers-color-scheme: light)">' +
      '<meta name="theme-color" content="#1e1f22" media="(prefers-color-scheme: dark)">',
  );
}
const metas = () =>
  [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map((m) => [
    m.getAttribute('media'),
    m.content,
  ]);

beforeEach(async () => {
  addMetas();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    await i18n.changeLanguage('en');
  });
  act(() => {
    root.render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>,
    );
  });
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
  document.head.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
  window.localStorage.clear();
  document.documentElement.className = '';
});

const click = () => {
  act(() => {
    container.querySelector('button')?.click();
  });
};

describe('ThemeToggle and theme-color', () => {
  it('gives both tags the chosen theme color, media untouched, then restores them', () => {
    const original = metas();
    click(); // light
    expect(metas()).toEqual([
      ['(prefers-color-scheme: light)', '#f2f3f5'],
      ['(prefers-color-scheme: dark)', '#f2f3f5'],
    ]);
    click(); // dark
    expect(metas()).toEqual([
      ['(prefers-color-scheme: light)', '#1e1f22'],
      ['(prefers-color-scheme: dark)', '#1e1f22'],
    ]);
    click(); // back to system
    expect(metas()).toEqual(original);
  });
});
