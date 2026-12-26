import { describe, expect, it } from 'vitest';
import type { SiteConfig } from '@/config/types';
import { sortSites } from './sortSites';

const site = (id: string, state: SiteConfig['state'] = 'live'): SiteConfig => ({
  id,
  name: id,
  host: `${id}.eadroma.dev`,
  description: { fr: 'x', en: 'x' },
  color: '#5865f2',
  state,
});

const config = [site('a'), site('b'), site('c'), site('d', 'soon'), site('e'), site('f')];

describe('sortSites', () => {
  it('puts down first, then slow, up and soon, config order within', () => {
    const views = sortSites(config, [
      { id: 'a', name: 'a', host: 'a.eadroma.dev', state: 'up', httpStatus: 200, ms: 100 },
      { id: 'b', name: 'b', host: 'b.eadroma.dev', state: 'slow', httpStatus: 200, ms: 1500 },
      { id: 'c', name: 'c', host: 'c.eadroma.dev', state: 'down', httpStatus: 503, ms: 80 },
      { id: 'd', name: 'd', host: 'd.eadroma.dev', state: 'soon' },
      { id: 'e', name: 'e', host: 'e.eadroma.dev', state: 'down' },
      { id: 'f', name: 'f', host: 'f.eadroma.dev', state: 'up', httpStatus: 200, ms: 90 },
    ]);
    expect(views.map((v) => [v.config.id, v.state])).toEqual([
      ['c', 'down'],
      ['e', 'down'],
      ['b', 'slow'],
      ['a', 'up'],
      ['f', 'up'],
      ['d', 'soon'],
    ]);
    expect(views[0]).toMatchObject({ httpStatus: 503, ms: 80 });
  });

  it('keeps every configured site, unknown when the API says nothing', () => {
    const views = sortSites(config, [{ id: 'b', name: 'b', host: 'b.eadroma.dev', state: 'up' }]);
    expect(views.map((v) => [v.config.id, v.state])).toEqual([
      ['b', 'up'],
      ['a', 'unknown'],
      ['c', 'unknown'],
      ['e', 'unknown'],
      ['f', 'unknown'],
      ['d', 'soon'],
    ]);
  });

  it('ignores a site the config does not list', () => {
    expect(
      sortSites(
        [site('a')],
        [{ id: 'evil', name: 'evil', host: 'evil.eadroma.dev', state: 'down' }],
      ).map((v) => v.config.id),
    ).toEqual(['a']);
  });
});
