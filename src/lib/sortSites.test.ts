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
      { id: 'a', state: 'up', httpStatus: 200, ms: 100 },
      { id: 'b', state: 'slow', httpStatus: 200, ms: 1500 },
      { id: 'c', state: 'down', httpStatus: 503, ms: 80 },
      { id: 'd', state: 'soon' },
      { id: 'e', state: 'down' },
      { id: 'f', state: 'up', httpStatus: 200, ms: 90 },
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
    const views = sortSites(config, [{ id: 'b', state: 'up' }]);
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
    expect(sortSites([site('a')], [{ id: 'evil', state: 'down' }]).map((v) => v.config.id)).toEqual(
      ['a'],
    );
  });
});
