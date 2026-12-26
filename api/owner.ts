import { repos as publicRepos } from '../src/config/repos.js';
import { sites } from '../src/config/sites.js';
import type { RepoConfig } from '../src/config/types.js';
import {
  OUTAGE_DAYS,
  type Outage,
  type OwnerError,
  type OwnerRepoStatus,
  type OwnerResponse,
} from '../src/types/owner.js';
import {
  fetchDependabotAlerts,
  fetchOwnerRepos,
  GithubError,
  parseOwnerRepos,
} from './_lib/github.js';
import { json, requireOwner } from './_lib/session.js';
import { readOutages, UpstashError, upstashConfigured, type StoredOutage } from './_lib/upstash.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The outages that ended within the last OUTAGE_DAYS days (an outage that started earlier and
 * ended inside the window is kept), most recent start first; equal starts by site config order.
 * The same site and start logged twice is one outage: the entry that ends last is kept.
 */
export function recentOutages(list: StoredOutage[], now: Date): Outage[] {
  const since = now.getTime() - OUTAGE_DAYS * DAY_MS;
  const order = new Map(sites.map((site, i) => [site.id, i]));
  // Starts are normalized ISO strings (parseOutage), so equal instants are equal keys.
  const unique = new Map<string, StoredOutage>();
  for (const outage of list) {
    if (Date.parse(outage.end) < since) continue;
    const key = `${outage.siteId}\n${outage.start}`;
    const seen = unique.get(key);
    if (!seen || Date.parse(outage.end) > Date.parse(seen.end)) unique.set(key, outage);
  }
  return [...unique.values()]
    .sort(
      (a, b) =>
        Date.parse(b.start) - Date.parse(a.start) ||
        (order.get(a.siteId) ?? 0) - (order.get(b.siteId) ?? 0),
    )
    .map(({ siteId, start, end }) => ({ siteId, start, end }));
}

/** The outage log of the live sites, read-only; a generic code when it cannot be read. */
async function ownerOutages(now: Date): Promise<{ outages: Outage[]; error?: OwnerError }> {
  if (!upstashConfigured()) {
    console.warn('upstash: outage log is not configured');
    return { outages: [], error: 'unavailable' };
  }
  try {
    const live = sites.filter((site) => site.state === 'live').map((site) => site.id);
    const { outages, partial } = await readOutages(live);
    const recent = recentOutages(outages, now);
    return partial ? { outages: recent, error: 'unavailable' } : { outages: recent };
  } catch (error) {
    // UpstashError messages are generic; anything else is reduced to its name.
    console.error(
      error instanceof UpstashError
        ? error.message
        : `upstash: ${error instanceof Error ? error.name : 'unknown error'}`,
    );
    return { outages: [], error: 'unavailable' };
  }
}

/** The public config, then OWNER_REPOS, without the same repository twice. */
function alertRepos(ownerRepos: RepoConfig[]): RepoConfig[] {
  const seen = new Set<string>();
  return [...publicRepos, ...ownerRepos].filter((repo) => {
    const key = `${repo.owner}/${repo.name}`.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function ownerRepoStatuses(
  repos: RepoConfig[],
): Promise<{ repos: OwnerRepoStatus[]; error?: OwnerError }> {
  try {
    const { repos: list, skipped } = await fetchOwnerRepos(repos);
    // A repository GitHub left out (no access, renamed): the list is incomplete, say so.
    return skipped > 0 ? { repos: list, error: 'forbidden' } : { repos: list };
  } catch (error) {
    // GithubError messages are generic; anything else is reduced to its name.
    console.error(
      error instanceof GithubError
        ? error.message
        : `github: ${error instanceof Error ? error.name : 'unknown error'}`,
    );
    return { repos: [], error: 'unavailable' };
  }
}

/**
 * GET /api/owner: Dependabot alerts, the OWNER_REPOS repositories and the outage log of the last
 * 30 days, for the signed-in owner only. requireOwner answers 401 before anything reaches GitHub
 * or Upstash. Every answer, errors included,
 * goes through json(): `Cache-Control: private, no-store`.
 */
export async function GET(request: Request): Promise<Response> {
  const session = await requireOwner(request);
  if (session instanceof Response) return session;
  try {
    const ownerRepos = parseOwnerRepos(process.env.OWNER_REPOS);
    const now = new Date();
    const checkedAt = now.toISOString();
    const [alerts, repos, outages] = await Promise.all([
      fetchDependabotAlerts(alertRepos(ownerRepos)),
      ownerRepoStatuses(ownerRepos),
      ownerOutages(now),
    ]);
    const body: OwnerResponse = {
      checkedAt,
      alerts: alerts.alerts,
      ...(alerts.error && { alertsError: alerts.error }),
      repos: repos.repos,
      ...(repos.error && { reposError: repos.error }),
      outages: outages.outages,
      ...(outages.error && { outagesError: outages.error }),
    };
    return json(body);
  } catch (error) {
    console.error(`owner: ${error instanceof Error ? error.name : 'unknown error'}`);
    return json({ error: 'internal' }, 500);
  }
}
