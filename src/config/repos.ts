import type { RepoConfig } from './types';

const owner = 'Eadroma';

/**
 * The public repositories shown on the home page, in this order. Private ones never go here
 * (this file ends up in the bundle): they live in the server-side OWNER_REPOS variable.
 */
export const repos: RepoConfig[] = [
  { owner, name: 'Discord-Portfolio', siteId: 'portfolio' },
  { owner, name: 'AL-command-center' },
  { owner, name: 'BudgetPlanner', siteId: 'budget' },
  { owner, name: 'google-dashboard' },
  { owner, name: 'pokemmo-box', siteId: 'pokemmo' },
  { owner, name: 'Brumegarde', siteId: 'brumegarde' },
  { owner, name: 'Scriptoria', siteId: 'scriptoria' },
  { owner, name: 'Arkan' },
  { owner, name: 'eadroma-vault' },
  { owner, name: 'RiotAccountManager' },
];
