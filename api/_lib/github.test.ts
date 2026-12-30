import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RepoConfig } from '../../src/config/types';
import {
  buildQuery,
  ciState,
  fetchDependabotAlerts,
  fetchOwnerRepos,
  fetchRepos,
  GithubError,
  MAX_OWNER_REPOS,
  ownerToken,
  parseOwnerRepos,
  sortAlerts,
} from './github';

const repos: RepoConfig[] = [
  { owner: 'Eadroma', name: 'Discord-Portfolio', siteId: 'portfolio' },
  { owner: 'Eadroma', name: 'Arkan' },
];

// A fake token: the real one only ever lives in Vercel's environment.
const token = 'test-token';

const commit = (rollup: string | null, messageHeadline = 'feat: something (#1)') => ({
  messageHeadline,
  statusCheckRollup: rollup === null ? null : { state: rollup },
});

const node = (rollup: string | null, extra: Record<string, unknown> = {}) => ({
  isPrivate: false,
  primaryLanguage: { name: 'TypeScript', color: '#3178c6' },
  pullRequests: { totalCount: 2 },
  defaultBranchRef: {
    target: {
      committedDate: '2026-12-24T12:40:00Z',
      history: { nodes: [commit(rollup)] },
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

  describe('CI of main', () => {
    const CHANGELOG = 'chore(changelog): #48 [skip ci]';
    const headDate = '2026-12-30T10:00:00Z';
    const read = async (history: unknown) => {
      const target = { committedDate: headDate, history };
      const fetch = answer({ data: { r0: node(null, { defaultBranchRef: { target } }) } });
      return (await fetchRepos(repos.slice(0, 1), { fetch, token }))[0];
    };

    it('passes over a [skip ci] head without rollup, and keeps its date', async () => {
      const repo = await read({ nodes: [commit(null, CHANGELOG), commit('FAILURE')] });
      expect(repo).toMatchObject({ ci: 'failure', lastCommitAt: headDate });
    });

    it('passes over a changelog commit whose only status is a Vercel success', async () => {
      const repo = await read({ nodes: [commit('SUCCESS', CHANGELOG), commit('FAILURE')] });
      expect(repo).toMatchObject({ ci: 'failure', lastCommitAt: headDate });
    });

    it('takes the head when it has a real CI, whatever came before', async () => {
      expect((await read({ nodes: [commit('SUCCESS'), commit('FAILURE')] })).ci).toBe('success');
      expect((await read({ nodes: [commit('PENDING'), commit('FAILURE')] })).ci).toBe('pending');
    });

    // The order GitHub returns on a repository merged by merge commit (discord-assistant#93).
    it.each([
      [null, 'none'],
      ['SUCCESS', 'success'],
    ])('stops at the merge (rollup %s), never reads the commits of its PR', async (merge, ci) => {
      const nodes = [
        commit(null, 'chore(changelog): #93 [skip ci]'),
        commit(merge, 'Merge pull request #93'),
        commit('FAILURE'),
        commit('FAILURE'),
        commit('SUCCESS'),
      ];
      expect((await read({ nodes })).ci).toBe(ci);
      // Same answer before the changelog commit is pushed.
      expect((await read({ nodes: nodes.slice(1) })).ci).toBe(ci);
    });

    it('is none when no commit has a real CI', async () => {
      const without = Array.from({ length: 5 }, () => commit(null));
      expect((await read({ nodes: without })).ci).toBe('none');
      expect((await read({ nodes: [commit('SUCCESS', CHANGELOG)] })).ci).toBe('none');
    });

    it.each([
      ['absent', undefined],
      ['null', null],
      ['not an object', 'x'],
      ['without a list', { nodes: {} }],
      ['a list of odd nodes', { nodes: [null, 'x', {}, { statusCheckRollup: 'SUCCESS' }] }],
    ])('is none when history is %s', async (_, history) => {
      expect((await read(history)).ci).toBe('none');
    });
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
    expect(query).toContain('history(first: 5)');
  });
});

describe('fetchOwnerRepos', () => {
  it('keeps private repositories and flags them, unlike fetchRepos', async () => {
    const data = { data: { r0: node('SUCCESS', { isPrivate: true }), r1: node(null) } };
    const owner = await fetchOwnerRepos(repos, { fetch: answer(data), token });
    expect(owner.skipped).toBe(0);
    expect(owner.repos.map((r) => [r.fullName, r.isPrivate])).toEqual([
      ['Eadroma/Discord-Portfolio', true],
      ['Eadroma/Arkan', false],
    ]);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const pub = await fetchRepos(repos, { fetch: answer(data), token });
    expect(pub.map((r) => r.fullName)).toEqual(['Eadroma/Arkan']);
    expect(pub[0]).not.toHaveProperty('isPrivate');
  });

  it('counts the repositories GitHub left out (null node), one or all', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const errors = [{ type: 'NOT_FOUND', message: 'Could not resolve to a Repository' }];
    const one = await fetchOwnerRepos(repos, {
      fetch: answer({ data: { r0: null, r1: node(null) }, errors }),
      token,
    });
    expect(one).toMatchObject({ skipped: 1, repos: [{ fullName: 'Eadroma/Arkan' }] });
    const all = await fetchOwnerRepos(repos, {
      fetch: answer({ data: { r0: null, r1: null }, errors }),
      token,
    });
    expect(all).toEqual({ repos: [], skipped: 2 });
  });

  it('logs a skipped repository by position, never by name', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await fetchOwnerRepos([{ owner: 'someone', name: 'secret-project' }], {
      fetch: answer({ data: { r0: null } }),
      token,
    });
    expect(warn).toHaveBeenCalledWith('github: skipped repository #1');
    expect(JSON.stringify(warn.mock.calls)).not.toContain('secret-project');
  });

  it('throws a generic GithubError like fetchRepos', async () => {
    const fetch = answer({ message: 'Bad credentials' }, 401);
    await expect(fetchOwnerRepos(repos, { fetch, token })).rejects.toThrow('github: HTTP 401');
  });
});

describe('parseOwnerRepos', () => {
  it('reads comma-separated owner/name entries, trimmed', () => {
    expect(parseOwnerRepos(' someone/private-a ,someone/b.c_d ,')).toEqual([
      { owner: 'someone', name: 'private-a' },
      { owner: 'someone', name: 'b.c_d' },
    ]);
    expect(parseOwnerRepos(undefined)).toEqual([]);
    expect(parseOwnerRepos('')).toEqual([]);
  });

  it('ignores invalid and duplicate entries and logs them without their value', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const bad = [
      'someone/..',
      'someone/.',
      'someone',
      'someone/a/b',
      '-someone/a',
      'someone/a b',
      'someone/a%2F..',
      '../secret-x',
      'https://github.com/someone/a',
    ];
    expect(parseOwnerRepos([...bad, 'someone/ok', 'SOMEONE/OK'].join(','))).toEqual([
      { owner: 'someone', name: 'ok' },
    ]);
    expect(warn).toHaveBeenCalledTimes(bad.length + 1);
    expect(warn).toHaveBeenCalledWith('owner: ignored OWNER_REPOS entry #1 (invalid)');
    expect(warn).toHaveBeenLastCalledWith('owner: ignored OWNER_REPOS entry #11 (duplicate)');
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/someone|secret-x|github\.com/i);
  });

  it(`keeps at most ${MAX_OWNER_REPOS} repositories`, () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const list = Array.from({ length: MAX_OWNER_REPOS + 3 }, (_, i) => `someone/r${i}`);
    expect(parseOwnerRepos(list.join(','))).toHaveLength(MAX_OWNER_REPOS);
  });
});

describe('fetchDependabotAlerts', () => {
  const alert = (severity: string, pkg: string) => ({
    number: 1,
    state: 'open',
    dependency: { package: { ecosystem: 'npm', name: pkg } },
    security_advisory: { severity, summary: 'Something' },
  });
  const byUrl = (map: Record<string, () => Response>) =>
    vi.fn((input: string | URL | Request) => {
      const url = input instanceof Request ? input.url : input.toString();
      const key = Object.keys(map).find((k) => url.includes(`/repos/${k}/`));
      return Promise.resolve(key ? map[key]() : Response.json({}, { status: 500 }));
    });

  it('counts open alerts by severity and lists the packages, per repository', async () => {
    const fetch = byUrl({
      'Eadroma/Discord-Portfolio': () =>
        Response.json([alert('high', 'vite'), alert('medium', 'undici'), alert('high', 'vite')]),
      'Eadroma/Arkan': () => Response.json([]),
    });
    const result = await fetchDependabotAlerts(repos, { fetch, token });
    expect(result).toEqual({
      alerts: [
        {
          fullName: 'Eadroma/Discord-Portfolio',
          total: 3,
          bySeverity: { critical: 0, high: 2, medium: 1, low: 0 },
          packages: ['undici', 'vite'],
        },
      ],
    });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      'https://api.github.com/repos/Eadroma/Discord-Portfolio/dependabot/alerts?state=open&per_page=100',
    );
    expect((init.headers as Record<string, string>).Authorization).toBe(`bearer ${token}`);
  });

  it('flags more than one page', async () => {
    const fetch = vi.fn(() =>
      Promise.resolve(
        Response.json([alert('low', 'a')], {
          headers: { link: '<https://api.github.com/x?after=y>; rel="next"' },
        }),
      ),
    );
    const { alerts } = await fetchDependabotAlerts(repos.slice(0, 1), { fetch, token });
    expect(alerts[0]?.more).toBe(true);
  });

  it('says forbidden when GitHub refuses, keeps the other repositories, no GitHub text', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const fetch = byUrl({
      'Eadroma/Discord-Portfolio': () =>
        Response.json(
          { message: 'Resource not accessible by personal access token' },
          { status: 403 },
        ),
      'Eadroma/Arkan': () => Response.json([alert('critical', 'openssl')]),
    });
    const result = await fetchDependabotAlerts(repos, { fetch, token });
    expect(result.error).toBe('forbidden');
    expect(result.alerts.map((a) => a.fullName)).toEqual(['Eadroma/Arkan']);
    expect(JSON.stringify(result)).not.toContain('Resource not accessible');
  });

  it('says unavailable, not forbidden, on a rate limit (429, or 403 with none left)', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    for (const response of [
      () => Response.json({ message: 'secondary rate limit' }, { status: 429 }),
      () =>
        Response.json(
          { message: 'API rate limit exceeded' },
          { status: 403, headers: { 'x-ratelimit-remaining': '0' } },
        ),
    ]) {
      const fetch = vi.fn(() => Promise.resolve(response()));
      expect(await fetchDependabotAlerts(repos.slice(0, 1), { fetch, token })).toEqual({
        alerts: [],
        error: 'unavailable',
      });
    }
    // A plain 403 with requests left is still a missing right.
    const forbidden = vi.fn(() =>
      Promise.resolve(
        Response.json({}, { status: 403, headers: { 'x-ratelimit-remaining': '4999' } }),
      ),
    );
    expect(
      (await fetchDependabotAlerts(repos.slice(0, 1), { fetch: forbidden, token })).error,
    ).toBe('forbidden');
  });

  it('counts an alert of unknown or missing severity as low', async () => {
    const fetch = answer([
      { security_advisory: { severity: 'moderate' } },
      { security_advisory: null },
      { security_advisory: { severity: 'high' } },
    ]);
    const { alerts } = await fetchDependabotAlerts(repos.slice(0, 1), { fetch, token });
    expect(alerts[0]).toMatchObject({
      total: 3,
      bySeverity: { critical: 0, high: 1, medium: 0, low: 2 },
    });
  });

  it('says unavailable on a network failure, a 5xx or an odd body', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const one = repos.slice(0, 1);
    for (const fetch of [
      vi.fn(() => Promise.reject(new TypeError('getaddrinfo ENOTFOUND'))),
      answer({ message: 'boom' }, 502),
      answer({ not: 'an array' }),
    ]) {
      expect(await fetchDependabotAlerts(one, { fetch, token })).toEqual({
        alerts: [],
        error: 'unavailable',
      });
    }
  });

  it('never calls GitHub without a token', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubEnv('OWNER_GITHUB_TOKEN', '');
    const fetch = answer([]);
    expect(await fetchDependabotAlerts(repos, { fetch })).toEqual({
      alerts: [],
      error: 'unavailable',
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('ignores package names that are not plain text', async () => {
    const fetch = answer([alert('low', 'ok-pkg'), alert('low', 'bad name\n'), alert('nope', 'x')]);
    const { alerts } = await fetchDependabotAlerts(repos.slice(0, 1), { fetch, token });
    expect(alerts[0]?.packages).toEqual(['ok-pkg', 'x']);
    expect(alerts[0]?.total).toBe(3);
    // The alert of unknown severity counts as low: the severities always add up to the total.
    expect(alerts[0]?.bySeverity.low).toBe(3);
  });
});

describe('sortAlerts', () => {
  const summary = (name: string, bySeverity: Partial<Record<string, number>>, total: number) => ({
    fullName: `example/${name}`,
    total,
    bySeverity: { critical: 0, high: 0, medium: 0, low: 0, ...bySeverity },
    packages: [],
  });

  it('puts the worst severity first, then the most alerts, then config order', () => {
    const list = [
      summary('low-many', { low: 9 }, 9),
      summary('medium', { medium: 1 }, 1),
      summary('high-1', { high: 1 }, 1),
      summary('critical', { critical: 1, low: 1 }, 2),
      summary('high-3', { high: 1, low: 2 }, 3),
      summary('high-1-bis', { high: 1 }, 1),
      summary('none', {}, 2),
    ];
    expect(sortAlerts(list).map((a) => a.fullName.split('/')[1])).toEqual([
      'critical',
      'high-3',
      'high-1',
      'high-1-bis',
      'medium',
      'low-many',
      'none',
    ]);
    // A new array: the input keeps its order.
    expect(list[0]?.fullName).toBe('example/low-many');
  });

  it('is applied by fetchDependabotAlerts', async () => {
    const fetch = vi.fn((input: string | URL | Request) => {
      const url = input instanceof Request ? input.url : input.toString();
      const severity = url.includes('/Arkan/') ? 'critical' : 'low';
      return Promise.resolve(
        Response.json([
          { dependency: { package: { name: 'x' } }, security_advisory: { severity } },
        ]),
      );
    });
    const { alerts } = await fetchDependabotAlerts(repos, { fetch, token });
    expect(alerts.map((a) => a.fullName)).toEqual(['Eadroma/Arkan', 'Eadroma/Discord-Portfolio']);
  });
});

describe('ownerToken', () => {
  const auth = (mock: ReturnType<typeof answer>) => {
    const [, init] = mock.mock.calls[0] as unknown as [string, RequestInit];
    return (init.headers as Record<string, string>).Authorization;
  };

  it('is OWNER_GITHUB_TOKEN, and both private calls use it', async () => {
    vi.stubEnv('GITHUB_TOKEN', 'public-token');
    vi.stubEnv('OWNER_GITHUB_TOKEN', 'owner-token');
    expect(ownerToken()).toBe('owner-token');
    vi.stubEnv('OWNER_GITHUB_TOKEN', ' owner-token\n');
    expect(ownerToken()).toBe('owner-token');
    const graphql = answer({ data: { r0: node('SUCCESS') } });
    await fetchOwnerRepos(repos.slice(0, 1), { fetch: graphql });
    const rest = answer([]);
    await fetchDependabotAlerts(repos.slice(0, 1), { fetch: rest });
    expect(auth(graphql)).toBe('bearer owner-token');
    expect(auth(rest)).toBe('bearer owner-token');
  });

  it('never falls back on GITHUB_TOKEN: missing, empty or spaces, no private call reaches GitHub', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubEnv('GITHUB_TOKEN', 'public-token');
    for (const value of [undefined, '', '  \n ']) {
      vi.stubEnv('OWNER_GITHUB_TOKEN', value);
      expect(ownerToken()).toBeUndefined();
      const fetch = answer({ data: { r0: node('SUCCESS') } });
      await expect(fetchOwnerRepos(repos.slice(0, 1), { fetch })).rejects.toBeInstanceOf(
        GithubError,
      );
      expect(await fetchDependabotAlerts(repos.slice(0, 1), { fetch })).toEqual({
        alerts: [],
        error: 'unavailable',
      });
      expect(fetch).not.toHaveBeenCalled();
    }
    // The log names the variable, never a value.
    expect(JSON.stringify(warn.mock.calls)).not.toContain('public-token');
  });

  it('is never used by the public fetchRepos (/api/status)', async () => {
    vi.stubEnv('OWNER_GITHUB_TOKEN', 'owner-token');
    vi.stubEnv('GITHUB_TOKEN', 'public-token');
    const fetch = answer({ data: { r0: node('SUCCESS') } });
    await fetchRepos(repos.slice(0, 1), { fetch });
    expect(auth(fetch)).toBe('bearer public-token');

    vi.stubEnv('GITHUB_TOKEN', '');
    const unused = answer({ data: { r0: node('SUCCESS') } });
    await expect(fetchRepos(repos.slice(0, 1), { fetch: unused })).rejects.toBeInstanceOf(
      GithubError,
    );
    expect(unused).not.toHaveBeenCalled();
  });
});
