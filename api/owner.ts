import { repos as publicRepos } from '../src/config/repos.js';
import type { RepoConfig } from '../src/config/types.js';
import type { OwnerError, OwnerRepoStatus, OwnerResponse } from '../src/types/owner.js';
import {
  fetchDependabotAlerts,
  fetchOwnerRepos,
  GithubError,
  parseOwnerRepos,
} from './_lib/github.js';
import { json, requireOwner } from './_lib/session.js';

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
 * GET /api/owner: Dependabot alerts and the OWNER_REPOS repositories, for the signed-in owner
 * only. requireOwner answers 401 before anything reaches GitHub. Every answer, errors included,
 * goes through json(): `Cache-Control: private, no-store`.
 */
export async function GET(request: Request): Promise<Response> {
  const session = await requireOwner(request);
  if (session instanceof Response) return session;
  try {
    const ownerRepos = parseOwnerRepos(process.env.OWNER_REPOS);
    const checkedAt = new Date().toISOString();
    const [alerts, repos] = await Promise.all([
      fetchDependabotAlerts(alertRepos(ownerRepos)),
      ownerRepoStatuses(ownerRepos),
    ]);
    const body: OwnerResponse = {
      checkedAt,
      alerts: alerts.alerts,
      ...(alerts.error && { alertsError: alerts.error }),
      repos: repos.repos,
      ...(repos.error && { reposError: repos.error }),
    };
    return json(body);
  } catch (error) {
    console.error(`owner: ${error instanceof Error ? error.name : 'unknown error'}`);
    return json({ error: 'internal' }, 500);
  }
}
