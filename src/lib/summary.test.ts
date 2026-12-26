import { describe, expect, it } from 'vitest';
import type { SiteConfig } from '@/config/types';
import type { RepoStatus, SiteState } from '@/types/status';
import { sortSites } from './sortSites';
import { summarize } from './summary';

const names = ['Portfolio', 'Budget', 'PokeMMO', 'Atelier', 'Agents'];
const config: SiteConfig[] = names.map((name, i) => ({
  id: name.toLowerCase(),
  name,
  host: `${name.toLowerCase()}.eadroma.dev`,
  description: { fr: 'x', en: 'x' },
  color: '#5865f2',
  state: i === 4 ? 'soon' : 'live',
}));

const views = (...states: SiteState[]) =>
  sortSites(
    config,
    states.map((state, i) => ({
      id: config[i].id,
      name: config[i].name,
      host: config[i].host,
      state,
    })),
  );
const repo = (ci: RepoStatus['ci']): RepoStatus => ({
  fullName: 'Eadroma/x',
  ci,
  openPrs: 0,
  lastCommitAt: '2026-12-24T12:00:00Z',
  language: null,
});

describe('summarize', () => {
  it('says all is well', () => {
    expect(summarize(views('up', 'up', 'up', 'up', 'soon'), [repo('success')])).toEqual({
      tone: 'ok',
      checked: 4,
      answering: 4,
      slow: [],
      down: [],
      ciFailures: 0,
    });
  });

  it('names the site that does not answer', () => {
    expect(summarize(views('up', 'down', 'up', 'up', 'soon'), [])).toMatchObject({
      tone: 'down',
      answering: 3,
      down: ['Budget'],
    });
  });

  it('counts a slow site as answering', () => {
    expect(summarize(views('up', 'slow', 'up', 'up', 'soon'), [])).toMatchObject({
      tone: 'slow',
      checked: 4,
      answering: 4,
      slow: ['Budget'],
    });
  });

  it('keeps down above slow when both happen', () => {
    expect(summarize(views('down', 'slow', 'up', 'down', 'soon'), [])).toMatchObject({
      tone: 'down',
      slow: ['Budget'],
      down: ['Portfolio', 'Atelier'],
    });
  });

  it('counts the failed CI runs only', () => {
    const repos = [repo('failure'), repo('pending'), repo('none'), repo('failure')];
    expect(summarize(views('up'), repos).ciFailures).toBe(2);
  });

  it('has nothing to say before any check', () => {
    expect(summarize(sortSites(config), []).tone).toBe('none');
  });
});
