import type { RepoConfig } from '../../src/config/types.js';
import type { CiState, RepoStatus } from '../../src/types/status.js';

const ENDPOINT = 'https://api.github.com/graphql';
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
  /** Defaults to process.env.GITHUB_TOKEN, read nowhere else. */
  token?: string;
  timeoutMs?: number;
}

const FIELDS = `
  isPrivate
  primaryLanguage { name color }
  pullRequests(states: OPEN) { totalCount }
  defaultBranchRef {
    target {
      ... on Commit { committedDate statusCheckRollup { state } }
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
 * One repository node, or null when it is missing, private or not shaped as asked (logged,
 * skipped): the response is public and cached, so a repository made private never shows.
 */
function parseRepo(node: unknown, repo: RepoConfig): RepoStatus | null {
  if (!isRecord(node) || node.isPrivate !== false) return null;
  const target = isRecord(node.defaultBranchRef) ? node.defaultBranchRef.target : null;
  if (!isRecord(target) || typeof target.committedDate !== 'string') return null;
  const prs = isRecord(node.pullRequests) ? node.pullRequests.totalCount : null;
  if (typeof prs !== 'number' || !Number.isInteger(prs) || prs < 0) return null;
  const rollup = isRecord(target.statusCheckRollup) ? target.statusCheckRollup.state : null;
  const lang = node.primaryLanguage;
  const language =
    isRecord(lang) && typeof lang.name === 'string'
      ? { name: lang.name, color: typeof lang.color === 'string' ? lang.color : null }
      : null;
  return {
    fullName: `${repo.owner}/${repo.name}`,
    ci: ciState(rollup),
    openPrs: prs,
    lastCommitAt: target.committedDate,
    language,
    ...(repo.siteId !== undefined && { siteId: repo.siteId }),
  };
}

/**
 * State of the configured public repositories, in config order. A repository GitHub doesn't
 * return (renamed, empty) or reports private is left out. Throws GithubError when the request fails.
 */
export async function fetchRepos(
  repos: RepoConfig[],
  options: GithubOptions = {},
): Promise<RepoStatus[]> {
  const token = options.token ?? process.env.GITHUB_TOKEN;
  if (!token) throw new GithubError('GITHUB_TOKEN is not set');
  if (repos.length === 0) return [];

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, options.timeoutMs ?? TIMEOUT_MS);
  let body: unknown;
  try {
    const response = await (options.fetch ?? fetch)(ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `bearer ${token}`,
        'Content-Type': 'application/json',
        'User-Agent': 'eadroma-dev',
      },
      body: JSON.stringify(buildQuery(repos)),
      signal: controller.signal,
    });
    if (!response.ok) throw new GithubError(`HTTP ${response.status}`);
    body = await response.json();
  } catch (error) {
    if (error instanceof GithubError) throw error;
    throw new GithubError('request failed');
  } finally {
    clearTimeout(timer);
  }

  const data = isRecord(body) ? body.data : null;
  if (!isRecord(data)) throw new GithubError('no data');
  const result: RepoStatus[] = [];
  repos.forEach((repo, i) => {
    const status = parseRepo(data[`r${i}`], repo);
    if (status) result.push(status);
    else console.warn(`github: skipped ${repo.owner}/${repo.name}`);
  });
  return result;
}
