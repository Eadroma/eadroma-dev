import type { SiteConfig } from './types';

/**
 * Every site shown on the home page, in this order: x.eadroma.dev, or a host of EXTERNAL_HOSTS. Public and bundled: nothing
 * private goes here. src/config/validate.ts checks it (src/config/config.test.ts).
 */
export const sites: SiteConfig[] = [
  {
    id: 'portfolio',
    name: 'Portfolio',
    host: 'portfolio.eadroma.dev',
    description: { fr: 'Profil, projets et contact.', en: 'Profile, projects and contact.' },
    color: '#5865f2',
    state: 'live',
    icon: { src: '/site-icons/portfolio/icon.png' },
  },
  {
    id: 'budget',
    name: 'Budget',
    host: 'budget.eadroma.dev',
    description: {
      fr: 'BudgetPlanner : registre et suivi de budget.',
      en: 'BudgetPlanner: ledger and budget tracking.',
    },
    color: '#3ba55c',
    state: 'soon',
  },
  {
    id: 'pokemmo',
    name: 'PokeMMO',
    host: 'pokemmo-box.pages.dev',
    description: {
      fr: 'Pokédex, team builder, alphas et essaims en direct.',
      en: 'Pokédex, team builder, live alphas and swarms.',
    },
    color: '#f23f43',
    state: 'live',
    icon: { src: '/site-icons/pokemmo/favicon.svg', pixelated: true },
  },
  {
    id: 'brumegarde',
    name: 'Brumegarde',
    host: 'brumegarde.eadroma.dev',
    description: {
      fr: 'Sans Foi ni Roi, jeu de plateau pour 3 à 6 joueurs.',
      en: 'Sans Foi ni Roi, a board game for 3–6 players.',
    },
    color: '#f2bc58',
    state: 'live',
    icon: { src: '/site-icons/brumegarde/favicon.svg', pixelated: true },
  },
  {
    id: 'scriptoria',
    name: 'Scriptoria',
    host: 'scriptoria.eadroma.dev',
    description: {
      fr: 'Atelier d’écriture hors ligne pour Windows et Linux, en préversion.',
      en: 'Offline writing workshop for Windows and Linux, in preview.',
    },
    color: '#78384a',
    state: 'live',
    icon: { src: '/site-icons/scriptoria/favicon.svg' },
  },
  {
    id: 'atelier',
    name: 'Atelier',
    host: 'atelier.eadroma.dev',
    description: {
      fr: 'Démo de portfolio pour L’Atelier du Rêve.',
      en: 'Portfolio demo for L’Atelier du Rêve.',
    },
    color: '#9b84ec',
    state: 'soon',
  },
  {
    id: 'dashboard',
    name: 'Dashboard',
    host: 'dashboard.eadroma.dev',
    description: {
      fr: 'Démo de l’extension Chrome « nouvel onglet ».',
      en: 'Demo of the new-tab Chrome extension.',
    },
    color: '#eb459e',
    state: 'soon',
  },
  {
    id: 'al',
    name: 'AL',
    host: 'al.eadroma.dev',
    description: {
      fr: 'Démo en lecture seule d’AL-command-center.',
      en: 'Read-only demo of AL-command-center.',
    },
    color: '#f0b232',
    state: 'soon',
  },
  {
    id: 'agents',
    name: 'Agents',
    host: 'agents.eadroma.dev',
    description: {
      fr: 'Suivi des PR ouvertes par les agents IA.',
      en: 'Tracking pull requests opened by AI agents.',
    },
    color: '#00a8fc',
    state: 'soon',
  },
];
