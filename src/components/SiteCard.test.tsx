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

const letter = () => container.querySelector<HTMLElement>('span[aria-hidden="true"]');

describe('SiteCard icon', () => {
  it('shows the portfolio icon, decorative, covering a near black rounded tile', () => {
    render(site('portfolio'));
    const img = container.querySelector('img');
    expect(img?.getAttribute('src')).toBe('/site-icons/portfolio/icon.png');
    expect(img?.getAttribute('alt')).toBe('');
    expect(img?.className).not.toContain('pixelated');
    expect(img?.className).toContain('object-cover');
    expect(img?.className).not.toContain('grayscale');
    expect(img?.parentElement?.className).toContain('bg-icon-tile');
    expect(img?.parentElement?.className).toContain('overflow-hidden');
    expect(img?.parentElement?.className).toContain('rounded-xl');
    expect(container.querySelector('h3')?.textContent).toBe('Portfolio');
  });

  it('shows the PokeMMO pixel art scaled with pixelated rendering', () => {
    render(site('pokemmo'));
    const img = container.querySelector('img');
    expect(img?.getAttribute('src')).toBe('/site-icons/pokemmo/favicon.svg');
    expect(img?.getAttribute('alt')).toBe('');
    expect(img?.className).toContain('[image-rendering:pixelated]');
    expect(img?.parentElement?.className).not.toContain('bg-icon-tile');
  });

  it('falls back to the letter when the image fails to load', () => {
    render(site('portfolio'));
    const img = container.querySelector('img');
    act(() => {
      img?.dispatchEvent(new Event('error'));
    });
    expect(container.querySelector('img')).toBeNull();
    expect(letter()?.textContent).toBe('P');
    expect(letter()?.style.backgroundColor).not.toBe('');
  });

  it('grays out the icon of a soon site, like the letter', () => {
    render({ ...site('portfolio'), state: 'soon' });
    expect(container.querySelector('img')?.className).toContain('grayscale');
  });

  it.each(['budget', 'atelier', 'dashboard', 'al', 'agents'])(
    'keeps the letter for %s, which has no icon',
    (id) => {
      const config = site(id);
      render(config);
      expect(container.querySelector('img')).toBeNull();
      expect(letter()?.textContent).toBe(config.name.charAt(0));
    },
  );

  it('keeps the letter, in the site color, for a live site without icon', () => {
    render({ ...site('portfolio'), icon: undefined });
    expect(container.querySelector('img')).toBeNull();
    expect(letter()?.textContent).toBe('P');
    expect(letter()?.style.backgroundColor).not.toBe('');
  });
});

describe('SiteCard host', () => {
  // The pieces a narrow card may put on separate lines: the text between two <wbr>.
  const pieces = (host: string) => {
    render({ ...site('portfolio'), host });
    const line = container.querySelector('h3 + p');
    expect(line?.textContent).toBe(host);
    return line?.innerHTML.split(/<wbr\s*\/?>/);
  };

  it.each([
    ['portfolio.eadroma.dev', ['portfolio', '.eadroma.dev']],
    ['pokemmo-box.pages.dev', ['pokemmo-box', '.pages.dev']],
    ['a.b.eadroma.dev', ['a', '.b', '.eadroma.dev']],
    ['eadroma.dev', ['eadroma.dev']],
    ['localhost', ['localhost']],
  ])('never breaks %s inside its last two labels', (host, expected) => {
    expect(pieces(host)).toEqual(expected);
  });
});

describe('SiteCard availability row', () => {
  const uptime = {
    days: Array.from({ length: 30 }, (_, i) =>
      new Date(Date.UTC(2026, 10, 27 + i)).toISOString().slice(0, 10),
    ),
    daily: Array<number>(30).fill(100),
  };
  const row = () => container.querySelector('[role="img"]');
  const show = (config: SiteConfig, props: { loading?: boolean } = {}) => {
    act(() => {
      root.render(
        <SiteCard
          site={{ config, state: config.state === 'soon' ? 'soon' : 'up' }}
          uptime={uptime}
          {...props}
        />,
      );
    });
  };

  it('sits between the state line and the link, inside the single card link', () => {
    show(site('portfolio'));
    expect(row()).not.toBeNull();
    const article = container.querySelector('article');
    const children = [...(article?.children ?? [])];
    expect(children.indexOf(row() as Element)).toBe(children.length - 2);
    expect(article?.querySelectorAll('a')).toHaveLength(1);
  });

  it('is absent while loading, for a soon site, and without history', () => {
    show(site('portfolio'), { loading: true });
    expect(row()).toBeNull();
    show(sites.find((s) => s.state === 'soon') ?? site('portfolio'));
    expect(row()).toBeNull();
    act(() => {
      root.render(<SiteCard site={{ config: site('portfolio'), state: 'up' }} />);
    });
    expect(row()).toBeNull();
  });
});
