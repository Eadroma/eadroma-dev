import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { repos } from './repos';
import { sites } from './sites';
import type { SiteConfig } from './types';
import { EXTERNAL_HOSTS, validateRepos, validateSites } from './validate';

const site = (overrides: Partial<SiteConfig> = {}): SiteConfig => ({
  id: 'portfolio',
  name: 'Portfolio',
  host: 'portfolio.eadroma.dev',
  description: { fr: 'Profil.', en: 'Profile.' },
  color: '#5865f2',
  state: 'live',
  ...overrides,
});

describe('src/config', () => {
  it('has a valid site list', () => {
    expect(validateSites(sites)).toEqual([]);
  });

  it('has a valid repository list', () => {
    expect(validateRepos(repos, sites)).toEqual([]);
  });

  it('lists the sites with their launch states', () => {
    expect(sites.map((s) => [s.id, s.state])).toEqual([
      ['portfolio', 'live'],
      ['budget', 'soon'],
      ['pokemmo', 'live'],
      ['brumegarde', 'live'],
      ['scriptoria', 'live'],
      ['atelier', 'soon'],
      ['dashboard', 'soon'],
      ['al', 'soon'],
      ['agents', 'soon'],
    ]);
  });

  it('uses the project icons for live sites', () => {
    expect(sites.filter((s) => s.icon).map((s) => [s.id, s.icon])).toEqual([
      ['portfolio', { src: '/site-icons/portfolio/icon.png' }],
      ['pokemmo', { src: '/site-icons/pokemmo/favicon.svg', pixelated: true }],
      ['brumegarde', { src: '/site-icons/brumegarde/favicon.svg', pixelated: true }],
      ['scriptoria', { src: '/site-icons/scriptoria/favicon.svg' }],
    ]);
  });

  it('has a file in public/ for every icon', () => {
    for (const s of sites) {
      if (s.icon)
        expect(
          existsSync(fileURLToPath(new URL(`../../public${s.icon.src}`, import.meta.url))),
        ).toBe(true);
    }
  });

  it('links Brumegarde to its public repository', () => {
    expect(repos).toContainEqual({
      owner: 'Eadroma',
      name: 'Brumegarde',
      siteId: 'brumegarde',
    });
  });

  it('links Scriptoria to its public repository', () => {
    expect(repos).toContainEqual({
      owner: 'Eadroma',
      name: 'Scriptoria',
      siteId: 'scriptoria',
    });
  });
});

describe('validateSites', () => {
  it('rejects a duplicate id', () => {
    const errors = validateSites([site(), site({ host: 'other.eadroma.dev' })]);
    expect(errors).toContain('duplicate id: portfolio');
  });

  it('rejects a duplicate host', () => {
    const errors = validateSites([site(), site({ id: 'other' })]);
    expect(errors).toContain('duplicate host: portfolio.eadroma.dev');
  });

  it.each([
    'portfolio.example.com',
    'eadroma.dev',
    'a.b.eadroma.dev',
    'portfolio.eadroma.dev.evil.com',
    'evil-eadroma.dev',
    'portfolio.eadroma.dev:8080',
    'portfolio.eadroma.dev/path',
    'https://portfolio.eadroma.dev',
    'Portfolio.eadroma.dev',
    '-x.eadroma.dev',
  ])('rejects the host %s', (host) => {
    expect(validateSites([site({ host })])).toEqual([
      'portfolio: host must be <name>.eadroma.dev or in EXTERNAL_HOSTS',
    ]);
  });

  it('accepts only the external hosts of the list, written exactly', () => {
    expect(EXTERNAL_HOSTS).toEqual(['pokemmo-box.pages.dev']);
    expect(validateSites([site({ host: 'pokemmo-box.pages.dev' })])).toEqual([]);
  });

  it.each([
    'other.pages.dev',
    'evil-pokemmo-box.pages.dev',
    'pokemmo-box.pages.dev.evil.com',
    'x.pokemmo-box.pages.dev',
    'Pokemmo-box.pages.dev',
    'pokemmo-box.pages.dev:8443',
    'pokemmo-box.pages.dev/path',
    'https://pokemmo-box.pages.dev',
    'pokemmo-box.pages.dev.',
    'pokemmo-box.pages.dev ',
    'pokemmo-box.pages.dev\n',
    'pokemmo-box\u200b.pages.dev',
    'p\u03bfkemmo-box.pages.dev',
    'xn--pokemmo-box.pages.dev',
  ])('rejects the external host %s, not in the list', (host) => {
    expect(validateSites([site({ host })])).toEqual([
      'portfolio: host must be <name>.eadroma.dev or in EXTERNAL_HOSTS',
    ]);
  });

  it.each(['#5865f', 'red', '5865f2', '#5865f2ff', 'rgb(0 0 0)'])(
    'rejects the color %s',
    (color) => {
      expect(validateSites([site({ color })])).toEqual(['portfolio: color must be #rrggbb']);
    },
  );

  it('rejects a missing translation and an unknown state', () => {
    const errors = validateSites([
      site({ description: { fr: 'Profil.', en: ' ' }, state: 'up' as SiteConfig['state'] }),
    ]);
    expect(errors).toEqual([
      'portfolio: description needs fr and en',
      'portfolio: state must be live or soon',
    ]);
  });

  it.each(['/site-icons/portfolio/icon.png', '/site-icons/portfolio/favicon.svg'])(
    'accepts the icon %s',
    (src) => {
      expect(validateSites([site({ icon: { src } })])).toEqual([]);
    },
  );

  it.each([
    'https://portfolio.eadroma.dev/icon.png',
    '//evil.example/icon.png',
    'data:image/svg+xml,<svg/>',
    'site-icons/portfolio/icon.png',
    '/icon.png',
    '/site-icons/pokemmo/favicon.svg',
    '/site-icons/portfolio/../pokemmo/favicon.svg',
    '/site-icons/portfolio/sub/icon.png',
    '/site-icons/portfolio/icon.png?v=1',
    '/site-icons/portfolio/icon.gif',
    '/site-icons/portfolio/icon.PNG',
    '/site-icons/portfolio/icon.png\n',
    '',
  ])('rejects the icon %s', (src) => {
    expect(validateSites([site({ icon: { src } })])).toEqual([
      'portfolio: icon must be /site-icons/portfolio/<name>.png or .svg',
    ]);
  });

  it('requires the portfolio site', () => {
    expect(validateSites([site({ id: 'budget', host: 'budget.eadroma.dev' })])).toEqual([
      'missing site: portfolio',
    ]);
  });
});

describe('validateRepos', () => {
  it('rejects a duplicate repository, whatever its case', () => {
    const errors = validateRepos(
      [
        { owner: 'Eadroma', name: 'Arkan' },
        { owner: 'eadroma', name: 'arkan' },
      ],
      [site()],
    );
    expect(errors).toEqual(['duplicate repository: eadroma/arkan']);
  });

  it('rejects a link to an unknown site', () => {
    expect(validateRepos([{ owner: 'Eadroma', name: 'Arkan', siteId: 'arkan' }], [site()])).toEqual(
      ['Arkan: unknown siteId arkan'],
    );
  });

  it('rejects names GitHub would not accept', () => {
    expect(validateRepos([{ owner: 'Ead/roma', name: 'a b' }], [site()])).toEqual([
      'a b: invalid owner',
      'a b: invalid repository name',
    ]);
  });
});
