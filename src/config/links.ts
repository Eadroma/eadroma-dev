import { sites } from './sites';

const portfolio = sites.find((site) => site.id === 'portfolio');
if (!portfolio) throw new Error('src/config/sites.ts has no portfolio site');

export const portfolioUrl = `https://${portfolio.host}/`;
export const sourceUrl = 'https://github.com/Eadroma/eadroma-dev';
