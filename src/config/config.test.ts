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

  it('lists the 7 sites of the mockup, the portfolio and PokeMMO live', () => {
    expect(sites.map((s) => [s.id, s.state])).toEqual([
      ['portfolio', 'live'],
      ['budget', 'soon'],
      ['pokemmo', 'live'],
      ['atelier', 'soon'],
      ['dashboard', 'soon'],
      ['al', 'soon'],
      ['agents', 'soon'],
    ]);
  });

  it('lists the 8 public repositories of the mockup', () => {
    expect(repos).toHaveLength(8);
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
