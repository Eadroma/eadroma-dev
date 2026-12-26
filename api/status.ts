import { repos } from '../src/config/repos.js';
import { sites } from '../src/config/sites.js';
import type { SiteConfig } from '../src/config/types.js';
import type { RepoStatus, SiteStatus, StatusResponse } from '../src/types/status.js';
import { checkSite } from './_lib/checkSite.js';
import { fetchRepos, GithubError } from './_lib/github.js';

/** Shared by everyone through the CDN: never anything private in this response. */
export const CACHE_CONTROL = 'public, s-maxage=300, stale-while-revalidate=600';

/** What every site entry carries from the config: only fields that are already public. */
function siteIdentity(site: SiteConfig): Pick<SiteStatus, 'id' | 'name' | 'host'> {
  return { id: site.id, name: site.name, host: site.host };
}

async function siteStatus(site: SiteConfig): Promise<SiteStatus> {
  if (site.state === 'soon') return { ...siteIdentity(site), state: 'soon' };
  return { ...siteIdentity(site), ...(await checkSite(site.host)) };
}

async function repoStatuses(): Promise<RepoStatus[] | null> {
  try {
    return await fetchRepos(repos);
  } catch (error) {
    // GithubError messages are generic; anything else is reduced to its name.
    console.error(
      error instanceof GithubError
        ? error.message
        : `github: ${error instanceof Error ? error.name : 'unknown error'}`,
    );
    return null;
  }
}

/**
 * GET /api/status. Takes no input at all (no query parameter, no header): sites come from
 * src/config/sites.ts and repositories from src/config/repos.ts only.
 */
export async function GET(): Promise<Response> {
  const checkedAt = new Date().toISOString();
  // Every site in parallel, each with its own 5 s limit, alongside the GitHub request.
  const [settled, repoList] = await Promise.all([
    Promise.allSettled(sites.map(siteStatus)),
    repoStatuses(),
  ]);
  const body: StatusResponse = {
    checkedAt,
    ...(repoList === null && { stale: true }),
    sites: settled.map((result, i) =>
      result.status === 'fulfilled' ? result.value : { ...siteIdentity(sites[i]), state: 'down' },
    ),
    repos: repoList ?? [],
  };
  return new Response(JSON.stringify(body), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': CACHE_CONTROL,
    },
  });
}
