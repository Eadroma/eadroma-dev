import type { RepoConfig, SiteConfig } from './types';

// One label under eadroma.dev, lowercase: no apex, no deeper subdomain, no port, no path.
const HOST = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.eadroma\.dev$/;
/**
 * The only hosts outside eadroma.dev a site may use, exactly as written: api/status requests
 * every live host, so adding one here lets the server call it (decision of the owner).
 * A pages.dev subdomain belongs to its Cloudflare project: remove the host from this list and
 * from sites.ts before the pokemmo-box project is deleted or renamed, or a third party could
 * take the name and the card would send visitors to them.
 */
export const EXTERNAL_HOSTS: readonly string[] = ['pokemmo-box.pages.dev'];
const COLOR = /^#[0-9a-f]{6}$/i;
const ID = /^[a-z0-9-]+$/;
// A local file in the site's own folder of public/site-icons: no URL, no "..", no query.
const ICON = /^\/site-icons\/([a-z0-9-]+)\/[a-z0-9-]+\.(?:png|svg)$/;
// GitHub's own rules for owner and repository names.
const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const REPO = /^[A-Za-z0-9._-]{1,100}$/;

function duplicates(values: string[]): string[] {
  return [...new Set(values.filter((value, index) => values.indexOf(value) !== index))];
}

/** Every problem of the site list, as readable messages; empty when the config is valid. */
export function validateSites(sites: SiteConfig[]): string[] {
  const errors: string[] = [];
  if (!sites.some((site) => site.id === 'portfolio')) errors.push('missing site: portfolio');
  for (const id of duplicates(sites.map((site) => site.id))) errors.push(`duplicate id: ${id}`);
  for (const host of duplicates(sites.map((site) => site.host)))
    errors.push(`duplicate host: ${host}`);
  for (const site of sites) {
    if (!ID.test(site.id)) errors.push(`${site.id}: id must be lowercase letters, digits and -`);
    if (!HOST.test(site.host) && !EXTERNAL_HOSTS.includes(site.host))
      errors.push(`${site.id}: host must be <name>.eadroma.dev or in EXTERNAL_HOSTS`);
    if (!COLOR.test(site.color)) errors.push(`${site.id}: color must be #rrggbb`);
    if (!site.name.trim()) errors.push(`${site.id}: empty name`);
    if (!site.description.fr.trim() || !site.description.en.trim())
      errors.push(`${site.id}: description needs fr and en`);
    if ((site.state as string) !== 'live' && (site.state as string) !== 'soon')
      errors.push(`${site.id}: state must be live or soon`);
    if (site.icon !== undefined && ICON.exec(site.icon.src)?.[1] !== site.id)
      errors.push(`${site.id}: icon must be /site-icons/${site.id}/<name>.png or .svg`);
  }
  return errors;
}

/** Every problem of the repository list against the sites; empty when the config is valid. */
export function validateRepos(repos: RepoConfig[], sites: SiteConfig[]): string[] {
  const errors: string[] = [];
  const keys = repos.map((repo) => `${repo.owner}/${repo.name}`.toLowerCase());
  for (const key of duplicates(keys)) errors.push(`duplicate repository: ${key}`);
  const siteIds = new Set(sites.map((site) => site.id));
  for (const repo of repos) {
    if (!OWNER.test(repo.owner)) errors.push(`${repo.name}: invalid owner`);
    if (!REPO.test(repo.name)) errors.push(`${repo.name}: invalid repository name`);
    if (repo.siteId !== undefined && !siteIds.has(repo.siteId))
      errors.push(`${repo.name}: unknown siteId ${repo.siteId}`);
  }
  return errors;
}
