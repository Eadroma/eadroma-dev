import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RepoConfig } from '../../src/config/types';
import { buildQuery, ciState, fetchRepos, GithubError } from './github';

const repos: RepoConfig[] = [
  { owner: 'Eadroma', name: 'Discord-Portfolio', siteId: 'portfolio' },
  { owner: 'Eadroma', name: 'Arkan' },
];

// A fake token: the real one only ever lives in Vercel's environment.
const token = 'test-token';

const node = (rollup: string | null, extra: Record<string, unknown> = {}) => ({
  isPrivate: false,
  primaryLanguage: { name: 'TypeScript', color: '#3178c6' },
  pullRequests: { totalCount: 2 },
  defaultBranchRef: {
    target: {
      committedDate: '2026-12-24T12:40:00Z',
      statusCheckRollup: rollup === null ? null : { state: rollup },
    },
  },
  ...extra,
});

const answer = (body: unknown, status = 200) =>
  vi.fn(() => Promise.resolve(Response.json(body, { status })));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('fetchRepos', () => {
  it('reads every repository in one GraphQL request', async () => {
    const fetch = answer({
      data: { r0: node('SUCCESS'), r1: node(null, { primaryLanguage: null }) },
    });
    const result = await fetchRepos(repos, { fetch, token });
    expect(result).toEqual([
      {
        fullName: 'Eadroma/Discord-Portfolio',
        ci: 'success',
        openPrs: 2,
        lastCommitAt: '2026-12-24T12:40:00Z',
        language: { name: 'TypeScript', color: '#3178c6' },
        siteId: 'portfolio',
      },
      {
        fullName: 'Eadroma/Arkan',
        ci: 'none',
        openPrs: 2,
        lastCommitAt: '2026-12-24T12:40:00Z',
        language: null,
      },
    ]);
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.github.com/graphql');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe(`bearer ${token}`);
    const sent = JSON.parse(init.body as string);
    expect(sent.variables).toEqual({
      o0: 'Eadroma',
      n0: 'Discord-Portfolio',
      o1: 'Eadroma',
      n1: 'Arkan',
    });
  });

  it('reads a null statusCheckRollup as none, not as an error', async () => {
    const result = await fetchRepos(repos.slice(0, 1), {
      fetch: answer({ data: { r0: node(null) } }),
      token,
    });
    expect(result[0]?.ci).toBe('none');
  });

  it('throws a generic error on a 401, without GitHub’s message', async () => {
    const fetch = answer({ message: 'Bad credentials', documentation_url: 'x' }, 401);
    const error = await fetchRepos(repos, { fetch, token }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GithubError);
    expect((error as Error).message).toBe('github: HTTP 401');
  });

  it('throws a generic error on a network failure or a body without data', async () => {
    const failing = vi.fn(() => Promise.reject(new TypeError('getaddrinfo ENOTFOUND secret')));
    await expect(fetchRepos(repos, { fetch: failing, token })).rejects.toThrow(
      'github: request failed',
    );
    const errors = answer({ data: null, errors: [{ message: 'Something private' }] });
    await expect(fetchRepos(repos, { fetch: errors, token })).rejects.toThrow('github: no data');
  });

  it('throws without a token and never calls GitHub', async () => {
    vi.stubEnv('GITHUB_TOKEN', '');
    const fetch = answer({});
    await expect(fetchRepos(repos, { fetch })).rejects.toBeInstanceOf(GithubError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reads GITHUB_TOKEN from the environment', async () => {
    vi.stubEnv('GITHUB_TOKEN', 'env-token');
    const fetch = answer({ data: { r0: node('SUCCESS') } });
    await fetchRepos(repos.slice(0, 1), { fetch });
    const init = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect((init[1].headers as Record<string, string>).Authorization).toBe('bearer env-token');
  });

  it('leaves out a repository GitHub does not return', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const fetch = answer({
      data: { r0: null, r1: node('FAILURE') },
      errors: [{ type: 'NOT_FOUND' }],
    });
    const result = await fetchRepos(repos, { fetch, token });
    expect(result.map((r) => [r.fullName, r.ci])).toEqual([['Eadroma/Arkan', 'failure']]);
  });

  it('leaves out a repository GitHub reports as private', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const fetch = answer({ data: { r0: node('SUCCESS', { isPrivate: true }), r1: node(null) } });
    const result = await fetchRepos(repos, { fetch, token });
    expect(result.map((r) => r.fullName)).toEqual(['Eadroma/Arkan']);
  });
});

describe('ciState', () => {
  it.each([
    ['SUCCESS', 'success'],
    ['FAILURE', 'failure'],
    ['ERROR', 'failure'],
    ['PENDING', 'pending'],
    ['EXPECTED', 'pending'],
    [null, 'none'],
    [undefined, 'none'],
  ])('maps %s to %s', (state, expected) => {
    expect(ciState(state)).toBe(expected);
  });
});

describe('buildQuery', () => {
  it('passes names as variables, never inside the query text', () => {
    const { query } = buildQuery([{ owner: 'Eadroma', name: 'Arkan' }]);
    expect(query).not.toContain('Arkan');
    expect(query).toContain('r0: repository(owner: $o0, name: $n0)');
    expect(query).toContain('pullRequests(states: OPEN) { totalCount }');
  });
});
