// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import { sites } from '@/config/sites';
import type { SiteConfig } from '@/config/types';
import SiteCard from './SiteCard';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    await i18n.changeLanguage('fr');
  });
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
});

function site(id: string): SiteConfig {
  const found = sites.find((s) => s.id === id);
  if (!found) throw new Error(`no site ${id}`);
  return found;
}

function render(config: SiteConfig) {
  act(() => {
    root.render(<SiteCard site={{ config, state: config.state === 'soon' ? 'soon' : 'up' }} />);
  });
}

describe('SiteCard icon', () => {
  it('shows the portfolio icon, decorative, without pixelated scaling', () => {
    render(site('portfolio'));
    const img = container.querySelector('img');
    expect(img?.getAttribute('src')).toBe('/site-icons/portfolio/icon.png');
    expect(img?.getAttribute('alt')).toBe('');
    expect(img?.className).not.toContain('pixelated');
    expect(container.querySelector('h3')?.textContent).toBe('Portfolio');
  });

  it('shows the PokeMMO pixel art scaled with pixelated rendering', () => {
    render(site('pokemmo'));
    const img = container.querySelector('img');
    expect(img?.getAttribute('src')).toBe('/site-icons/pokemmo/favicon.svg');
    expect(img?.getAttribute('alt')).toBe('');
    expect(img?.className).toContain('[image-rendering:pixelated]');
  });

  it.each(['budget', 'atelier', 'dashboard', 'al', 'agents'])(
    'keeps the letter for %s, which has no icon',
    (id) => {
      const config = site(id);
      render(config);
      expect(container.querySelector('img')).toBeNull();
      const letter = container.querySelector('span[aria-hidden="true"]');
      expect(letter?.textContent).toBe(config.name.charAt(0));
    },
  );

  it('keeps the letter, in the site color, for a live site without icon', () => {
    render({ ...site('portfolio'), icon: undefined });
    expect(container.querySelector('img')).toBeNull();
    const letter = container.querySelector<HTMLElement>('span[aria-hidden="true"]');
    expect(letter?.textContent).toBe('P');
    expect(letter?.style.backgroundColor).not.toBe('');
  });
});
