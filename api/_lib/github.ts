import type { RepoConfig } from '../../src/config/types.js';
import {
  MAX_PACKAGES,
  SEVERITIES,
  type DependabotSummary,
  type OwnerError,
  type OwnerRepoStatus,
  type Severity,
} from '../../src/types/owner.js';
import type { CiState, RepoStatus } from '../../src/types/status.js';

const ENDPOINT = 'https://api.github.com/graphql';
const REST = 'https://api.github.com';
const TIMEOUT_MS = 5_000;

/**
 * Thrown for every GitHub failure. Its message is generic (HTTP status at most): never GitHub's
 * own text, never the token. Callers log it and answer without repositories.
 */
export class GithubError extends Error {
  constructor(message: string) {
    super(`github: ${message}`);
    this.name = 'GithubError';
  }
}

export interface GithubOptions {
  fetch?: typeof fetch;
  /**
   * Defaults to GITHUB_TOKEN (public calls) or ownerToken(), that is OWNER_GITHUB_TOKEN (private
   * calls); both are read nowhere else.
   */
  token?: string;
  timeoutMs?: number;
}

const FIELDS = `
  isPrivate
  primaryLanguage { name color }
  pullRequests(states: OPEN) { totalCount }
  defaultBranchRef {
    target {
      ... on Commit {
        committedDate
        history(first: 5) { nodes { messageHeadline statusCheckRollup { state } } }
      }
    }
  }`;

/** One GraphQL query for every repository, owner and name passed as variables. */
export function buildQuery(repos: RepoConfig[]): {
  query: string;
  variables: Record<string, string>;
} {
  const variables: Record<string, string> = {};
  const params: string[] = [];
  const fields = repos.map((repo, i) => {
    variables[`o${i}`] = repo.owner;
    variables[`n${i}`] = repo.name;
    params.push(`$o${i}: String!`, `$n${i}: String!`);
    return `r${i}: repository(owner: $o${i}, name: $n${i}) {${FIELDS}\n}`;
  });
  return { query: `query(${params.join(', ')}) {\n${fields.join('\n')}\n}`, variables };
}

/** GitHub's StatusState, reduced to the contract. No rollup means no CI: `none`. */
export function ciState(state: unknown): CiState {
  switch (state) {
    case 'SUCCESS':
      return 'success';
    case 'FAILURE':
    case 'ERROR':
      return 'failure';
    case 'PENDING':
    case 'EXPECTED':
      return 'pending';
    default:
      return 'none';
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/**
 * CI of the newest commit whose title has no `[skip ci]`; `none` while that commit has no rollup.
 * A `[skip ci]` commit (the changelog one after each merge) runs no GitHub Actions, but Vercel may
 * still set a SUCCESS on it, which would hide a red merge. It is the only form our workflows write.
 * Never look further: `history` follows every parent, so after a merge commit come the commits of
 * its PR, whose CI was never the one of main.
 */
function lastCi(history: unknown): CiState {
  const nodes = isRecord(history) && Array.isArray(history.nodes) ? history.nodes : [];
  const commit = (nodes as unknown[]).find(
    (node) =>
      !isRecord(node) ||
      typeof node.messageHeadline !== 'string' ||
      !node.messageHeadline.includes('[skip ci]'),
  );
  const rollup = isRecord(commit) ? commit.statusCheckRollup : null;
  return ciState(isRecord(rollup) ? rollup.state : null);
}

/**
 * One repository node, or null when it is missing or not shaped as asked (logged, skipped).
 * Private repositories are dropped unless `privacy` is `'keepPrivate'` (api/owner only): the public
 * response is cached by the CDN, so a repository made private never shows there.
 */
function parseRepo(
  node: unknown,
  repo: RepoConfig,
  privacy: Privacy,
): { status: RepoStatus; isPrivate: boolean } | null {
  if (!isRecord(node) || typeof node.isPrivate !== 'boolean') return null;
  if (node.isPrivate && privacy !== 'keepPrivate') return null;
  const target = isRecord(node.defaultBranchRef) ? node.defaultBranchRef.target : null;
  if (!isRecord(target) || typeof target.committedDate !== 'string') return null;
  const prs = isRecord(node.pullRequests) ? node.pullRequests.totalCount : null;
  if (typeof prs !== 'number' || !Number.isInteger(prs) || prs < 0) return null;
  const lang = node.primaryLanguage;
  const language =
    isRecord(lang) && typeof lang.name === 'string'
      ? { name: lang.name, color: typeof lang.color === 'string' ? lang.color : null }
      : null;
  const status: RepoStatus = {
    fullName: `${repo.owner}/${repo.name}`,
    ci: lastCi(target.history),
    openPrs: prs,
    lastCommitAt: target.committedDate,
    language,
    ...(repo.siteId !== undefined && { siteId: repo.siteId }),
  };
  return { status, isPrivate: node.isPrivate };
}

/** Never a boolean or a default: dropping private repositories must stay the obvious path. */
type Privacy = 'publicOnly' | 'keepPrivate';

function signalAfter(ms: number | undefined) {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, ms ?? TIMEOUT_MS);
  return { signal: controller.signal, done: () => clearTimeout(timer) };
}

const headers = (token: string) => ({
  Authorization: `bearer ${token}`,
  'User-Agent': 'eadroma-dev',
});

/**
 * The token of every private call (fetchOwnerRepos, fetchDependabotAlerts), chosen here only:
 * OWNER_GITHUB_TOKEN, never GITHUB_TOKEN. The public token only sees the public repositories, so a
 * bug in the cached /api/status or a leak of that token leaves the private ones out of reach.
 * Missing, empty or only spaces, the private calls fail as with no token at all (`unavailable`), GitHub untouched.
 */
export function ownerToken(): string | undefined {
  const token = process.env.OWNER_GITHUB_TOKEN?.trim();
  if (token) return token;
  console.warn('github: OWNER_GITHUB_TOKEN is not set');
  return undefined;
}

async function queryRepos(
  repos: RepoConfig[],
  options: GithubOptions,
  token: string | undefined,
  privacy: Privacy,
): Promise<{ list: { status: RepoStatus; isPrivate: boolean }[]; skipped: number }> {
  if (!token) throw new GithubError('GitHub token is not set');
  if (repos.length === 0) return { list: [], skipped: 0 };

  const { signal, done } = signalAfter(options.timeoutMs);
  let body: unknown;
  try {
    const response = await (options.fetch ?? fetch)(ENDPOINT, {
      method: 'POST',
      headers: { ...headers(token), 'Content-Type': 'application/json' },
      body: JSON.stringify(buildQuery(repos)),
      signal,
    });
    if (!response.ok) throw new GithubError(`HTTP ${response.status}`);
    body = await response.json();
  } catch (error) {
    if (error instanceof GithubError) throw error;
    throw new GithubError('request failed');
  } finally {
    done();
  }

  const data = isRecord(body) ? body.data : null;
  if (!isRecord(data)) throw new GithubError('no data');
  const list: { status: RepoStatus; isPrivate: boolean }[] = [];
  let skipped = 0;
  repos.forEach((repo, i) => {
    const parsed = parseRepo(data[`r${i}`], repo, privacy);
    if (parsed) {
      list.push(parsed);
      return;
    }
    skipped += 1;
    // Logged by position: an OWNER_REPOS name is private and stays out of the logs.
    console.warn(`github: skipped repository #${i + 1}`);
  });
  return { list, skipped };
}

/**
 * State of the configured public repositories, in config order, for the public /api/status. A
 * repository GitHub doesn't return (renamed, empty) or reports private is left out. Throws
 * GithubError when the request fails.
 */
export async function fetchRepos(
  repos: RepoConfig[],
  options: GithubOptions = {},
): Promise<RepoStatus[]> {
  const token = options.token ?? process.env.GITHUB_TOKEN;
  return (await queryRepos(repos, options, token, 'publicOnly')).list.map((repo) => repo.status);
}

/**
 * The owner's variant, for api/owner only (behind requireOwner, never cached): the same query,
 * but private repositories are kept and flagged. Never use it for a public response. `skipped`
 * counts the repositories GitHub did not return (usually a token without access to them): the
 * caller says so, without naming them.
 */
export async function fetchOwnerRepos(
  repos: RepoConfig[],
  options: GithubOptions = {},
): Promise<{ repos: OwnerRepoStatus[]; skipped: number }> {
  const token = options.token ?? ownerToken();
  const { list, skipped } = await queryRepos(repos, options, token, 'keepPrivate');
  return { repos: list.map(({ status, isPrivate }) => ({ ...status, isPrivate })), skipped };
}

// GitHub's own rules for owner and repository names, as in src/config/validate.ts, and stricter:
// a name made only of dots ("." or "..") would change the REST path, so it is refused.
const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const REPO = /^[A-Za-z0-9._-]{1,100}$/;
const DOTS = /^\.+$/;
/** More repositories would make too many Dependabot requests for one function call. */
export const MAX_OWNER_REPOS = 20;

/**
 * The repositories listed in OWNER_REPOS (`owner/name,owner/name`), server-side only. An invalid
 * or duplicate entry is ignored and logged by position, never by value: the names are private.
 */
export function parseOwnerRepos(value: string | undefined): RepoConfig[] {
  const result: RepoConfig[] = [];
  const seen = new Set<string>();
  const entries = (value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  entries.forEach((entry, i) => {
    const parts = entry.split('/');
    const [owner, name] = parts as [string, string | undefined];
    const valid =
      parts.length === 2 &&
      name !== undefined &&
      OWNER.test(owner) &&
      REPO.test(name) &&
      !DOTS.test(name);
    const key = entry.toLowerCase();
    if (!valid || seen.has(key)) {
      console.warn(
        `owner: ignored OWNER_REPOS entry #${i + 1} (${valid ? 'duplicate' : 'invalid'})`,
      );
      return;
    }
    if (result.length >= MAX_OWNER_REPOS) {
      console.warn(`owner: ignored OWNER_REPOS entry #${i + 1} (more than ${MAX_OWNER_REPOS})`);
      return;
    }
    seen.add(key);
    result.push({ owner, name });
  });
  return result;
}

const PACKAGE = /^[\x21-\x7e]{1,214}$/;

/** Open alerts of one repository, or the reason they could not be read. */
async function repoAlerts(
  repo: RepoConfig,
  token: string,
  options: GithubOptions,
): Promise<DependabotSummary | OwnerError> {
  const { signal, done } = signalAfter(options.timeoutMs);
  let body: unknown;
  let more = false;
  try {
    // Names are validated (config test, parseOwnerRepos) and encoded: they cannot change the path.
    const url = `${REST}/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}/dependabot/alerts?state=open&per_page=100`;
    const response = await (options.fetch ?? fetch)(url, {
      headers: {
        ...headers(token),
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      signal,
    });
    // Rate limit (429, or a 403 with no request left): GitHub is busy, not a missing right.
    if (
      response.status === 429 ||
      (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0')
    )
      return 'unavailable';
    // 401/403: no « Dependabot alerts: read » (or alerts turned off); 404: no access to the repo.
    if ([401, 403, 404].includes(response.status)) return 'forbidden';
    if (!response.ok) return 'unavailable';
    more = /rel="next"/.test(response.headers.get('link') ?? '');
    body = await response.json();
  } catch {
    return 'unavailable';
  } finally {
    done();
  }
  if (!Array.isArray(body)) return 'unavailable';

  const bySeverity = Object.fromEntries(SEVERITIES.map((s) => [s, 0])) as Record<Severity, number>;
  const packages = new Set<string>();
  let total = 0;
  for (const alert of body as unknown[]) {
    if (!isRecord(alert)) continue;
    total += 1;
    const advisory = isRecord(alert.security_advisory) ? alert.security_advisory : null;
    const severity = advisory?.severity;
    // An unknown or missing severity counts as low: every alert of the total is in a severity.
    bySeverity[
      (SEVERITIES as readonly unknown[]).includes(severity) ? (severity as Severity) : 'low'
    ] += 1;
    const dependency = isRecord(alert.dependency) ? alert.dependency : null;
    const pkg = isRecord(dependency?.package) ? dependency.package.name : null;
    if (typeof pkg === 'string' && PACKAGE.test(pkg)) packages.add(pkg);
  }
  return {
    fullName: `${repo.owner}/${repo.name}`,
    total,
    ...(more && { more: true }),
    bySeverity,
    packages: [...packages].sort().slice(0, MAX_PACKAGES),
  };
}

/**
 * Open Dependabot alerts of each repository, all in parallel, each with its own time limit.
 * Repositories without alerts are left out; the rest is sorted by sortAlerts. `error` is set when at least one repository could not
 * be read (`forbidden` wins over `unavailable`: it is the one the owner can fix). Never throws
 * GitHub's text: without a token, every repository is `unavailable`.
 */
export async function fetchDependabotAlerts(
  repos: RepoConfig[],
  options: GithubOptions = {},
): Promise<{ alerts: DependabotSummary[]; error?: OwnerError }> {
  const token = options.token ?? ownerToken();
  if (!token) return repos.length ? { alerts: [], error: 'unavailable' } : { alerts: [] };
  const results = await Promise.all(repos.map((repo) => repoAlerts(repo, token, options)));
  const alerts: DependabotSummary[] = [];
  const errors = new Set<OwnerError>();
  results.forEach((result, i) => {
    if (typeof result === 'string') {
      errors.add(result);
      console.warn(`github: Dependabot alerts of repository #${i + 1}: ${result}`);
    } else if (result.total > 0) {
      alerts.push(result);
    }
  });
  const error = errors.has('forbidden')
    ? 'forbidden'
    : errors.has('unavailable')
      ? 'unavailable'
      : undefined;
  return { alerts: sortAlerts(alerts), ...(error && { error }) };
}

/** Index of the most serious severity with an alert (0 = critical), SEVERITIES.length if none. */
const worst = (alert: DependabotSummary) => {
  const i = SEVERITIES.findIndex((s) => alert.bySeverity[s] > 0);
  return i === -1 ? SEVERITIES.length : i;
};

/**
 * Most serious first: by the worst severity (critical, high, medium, low), then by the number of
 * alerts, then in the given (config) order. Returns a new array.
 */
export const sortAlerts = (alerts: DependabotSummary[]): DependabotSummary[] =>
  alerts
    .map((alert, index) => ({ alert, index }))
    .sort(
      (a, b) =>
        worst(a.alert) - worst(b.alert) || b.alert.total - a.alert.total || a.index - b.index,
    )
    .map(({ alert }) => alert);
