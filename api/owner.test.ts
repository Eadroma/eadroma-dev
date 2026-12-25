import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { repos as publicRepos } from '../src/config/repos';
import { SESSION_COOKIE, signSession } from './_lib/session.js';

// Fake ids, secrets and repository names only: this repository becomes public.
const SECRET = 'session-secret-for-tests-only-32+';
const OWNER = '100000000000000001';

const fetchDependabotAlerts = vi.fn();
const fetchOwnerRepos = vi.fn();
vi.mock('./_lib/github.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./_lib/github')>()),
  fetchDependabotAlerts,
  fetchOwnerRepos,
}));

const { GET } = await import('./owner');
const { GithubError } = await import('./_lib/github');

const ownerCookie = async (sub = OWNER) => {
  const exp = Math.floor(Date.now() / 1000) + 60;
  return `${SESSION_COOKIE}=${await signSession({ sub, name: 'Owner', avatar: null, exp }, SECRET)}`;
};
const call = (cookie?: string) =>
  GET(new Request('https://eadroma.dev/api/owner', { headers: cookie ? { cookie } : {} }));

const privateRepo = {
  fullName: 'someone/private-a',
  ci: 'failure',
  openPrs: 3,
  lastCommitAt: '2026-12-24T14:00:00.000Z',
  language: null,
  isPrivate: true,
};
const summary = {
  fullName: 'Eadroma/Discord-Portfolio',
  total: 2,
  bySeverity: { critical: 0, high: 1, medium: 1, low: 0 },
  packages: ['undici', 'vite'],
};

beforeEach(() => {
  vi.stubEnv('SESSION_SECRET', SECRET);
  vi.stubEnv('OWNER_DISCORD_ID', OWNER);
  vi.stubEnv('OWNER_REPOS', 'someone/private-a, Eadroma/Arkan');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe('GET /api/owner', () => {
  it('answers 401, private and uncached, without a cookie, before any GitHub call', async () => {
    const res = await call();
    expect(res.status).toBe(401);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(await res.json()).toEqual({ error: 'unauthenticated' });
    expect(fetchDependabotAlerts).not.toHaveBeenCalled();
    expect(fetchOwnerRepos).not.toHaveBeenCalled();
  });

  it('answers 401 to a forged cookie and to a session for someone else', async () => {
    for (const cookie of [`${SESSION_COOKIE}=abc.def`, await ownerCookie('200000000000000002')]) {
      const res = await call(cookie);
      expect(res.status).toBe(401);
      expect(res.headers.get('cache-control')).toBe('private, no-store');
    }
    expect(fetchDependabotAlerts).not.toHaveBeenCalled();
    expect(fetchOwnerRepos).not.toHaveBeenCalled();
  });

  it('fails closed, uncached, when sign-in is not configured', async () => {
    vi.stubEnv('SESSION_SECRET', '');
    const res = await call(await ownerCookie());
    expect(res.status).toBe(500);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(fetchOwnerRepos).not.toHaveBeenCalled();
  });

  it('answers the owner with alerts and OWNER_REPOS, private and uncached', async () => {
    fetchDependabotAlerts.mockResolvedValue({ alerts: [summary] });
    fetchOwnerRepos.mockResolvedValue({ repos: [privateRepo], skipped: 0 });
    const res = await call(await ownerCookie());
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const body = await res.json();
    expect(body).toEqual({
      checkedAt: expect.any(String),
      alerts: [summary],
      repos: [privateRepo],
    });
    // Alerts: the public config, then OWNER_REPOS, the same repository once.
    const alertRepos = fetchDependabotAlerts.mock.calls[0]?.[0] as {
      owner: string;
      name: string;
    }[];
    expect(alertRepos.map((r) => `${r.owner}/${r.name}`)).toEqual([
      ...publicRepos.map((r) => `${r.owner}/${r.name}`),
      'someone/private-a',
    ]);
    expect(fetchOwnerRepos).toHaveBeenCalledWith([
      { owner: 'someone', name: 'private-a' },
      { owner: 'Eadroma', name: 'Arkan' },
    ]);
  });

  it('sends alerts sorted by worst severity, then count: critical, 2 high, medium', async () => {
    // The real fetchDependabotAlerts, with GitHub's REST answers faked per repository.
    const actual = await vi.importActual<typeof import('./_lib/github')>('./_lib/github');
    const alert = (severity: string) => ({
      dependency: { package: { name: 'pkg' } },
      security_advisory: { severity },
    });
    const answers: Record<string, unknown[]> = {
      'Eadroma/Discord-Portfolio': [alert('critical'), alert('high'), alert('low')],
      'Eadroma/BudgetPlanner': [alert('medium')],
      'someone/private-a': [alert('high'), alert('high')],
    };
    const github = vi.fn((input: string | URL | Request) => {
      const url = input instanceof Request ? input.url : input.toString();
      const key = Object.keys(answers).find((k) => url.includes(`/repos/${k}/`));
      return Promise.resolve(Response.json(key ? answers[key] : []));
    });
    fetchDependabotAlerts.mockImplementation(
      (list: Parameters<typeof actual.fetchDependabotAlerts>[0]) =>
        actual.fetchDependabotAlerts(list, { fetch: github, token: 'test-token' }),
    );
    fetchOwnerRepos.mockResolvedValue({ repos: [], skipped: 0 });
    const res = await call(await ownerCookie());
    const body = (await res.json()) as { alerts: { fullName: string; total: number }[] };
    // Config order is Discord-Portfolio, BudgetPlanner, ... then OWNER_REPOS: the sort moves the
    // two high alerts of someone/private-a before the medium one of BudgetPlanner.
    expect(body.alerts.map((a) => [a.fullName, a.total])).toEqual([
      ['Eadroma/Discord-Portfolio', 3],
      ['someone/private-a', 2],
      ['Eadroma/BudgetPlanner', 1],
    ]);
  });

  describe('with the real GitHub client', () => {
    // GitHub itself is faked; the token comes from the environment, as in production.
    const github = vi.fn((input: string | URL | Request) => {
      const url = input instanceof Request ? input.url : input.toString();
      return Promise.resolve(
        Response.json(url.endsWith('/graphql') ? { data: {} } : [], { status: 200 }),
      );
    });
    beforeEach(async () => {
      const actual = await vi.importActual<typeof import('./_lib/github')>('./_lib/github');
      fetchDependabotAlerts.mockImplementation(actual.fetchDependabotAlerts);
      fetchOwnerRepos.mockImplementation(actual.fetchOwnerRepos);
      vi.stubGlobal('fetch', github);
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      github.mockClear();
    });

    it('sends OWNER_GITHUB_TOKEN, never GITHUB_TOKEN, on both private calls', async () => {
      vi.stubEnv('GITHUB_TOKEN', 'public-token');
      vi.stubEnv('OWNER_GITHUB_TOKEN', 'owner-token');
      expect((await call(await ownerCookie())).status).toBe(200);
      const calls = github.mock.calls as unknown as [string, RequestInit][];
      const urls = calls.map(([url]) => url);
      expect(urls.some((url) => url.endsWith('/graphql'))).toBe(true);
      expect(urls.some((url) => url.includes('/dependabot/alerts'))).toBe(true);
      for (const [, init] of calls) {
        expect((init.headers as Record<string, string>).Authorization).toBe('bearer owner-token');
      }
    });

    it('answers unavailable without OWNER_GITHUB_TOKEN, even with GITHUB_TOKEN set', async () => {
      vi.stubEnv('GITHUB_TOKEN', 'public-token');
      vi.stubEnv('OWNER_GITHUB_TOKEN', undefined);
      const res = await call(await ownerCookie());
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('private, no-store');
      const body = await res.json();
      expect(body).toEqual({
        checkedAt: expect.any(String),
        alerts: [],
        alertsError: 'unavailable',
        repos: [],
        reposError: 'unavailable',
      });
      expect(JSON.stringify(body)).not.toMatch(/TOKEN/);
      expect(github).not.toHaveBeenCalled();
    });
  });

  it('passes on short error codes, never GitHub’s text', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fetchDependabotAlerts.mockResolvedValue({ alerts: [], error: 'forbidden' });
    fetchOwnerRepos.mockRejectedValue(new GithubError('HTTP 502'));
    const res = await call(await ownerCookie());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      checkedAt: expect.any(String),
      alerts: [],
      alertsError: 'forbidden',
      repos: [],
      reposError: 'unavailable',
    });
  });

  it('says forbidden when GitHub left out a tracked repository, without naming it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fetchDependabotAlerts.mockResolvedValue({ alerts: [] });
    fetchOwnerRepos.mockResolvedValue({ repos: [], skipped: 2 });
    const body = await (await call(await ownerCookie())).json();
    expect(body).toEqual({
      checkedAt: expect.any(String),
      alerts: [],
      repos: [],
      reposError: 'forbidden',
    });
    expect(JSON.stringify(body)).not.toContain('private-a');
  });

  it('answers a generic 500, uncached, on an unexpected error', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fetchDependabotAlerts.mockRejectedValue(new Error('token ghp_secret leaked in message'));
    fetchOwnerRepos.mockResolvedValue({ repos: [], skipped: 0 });
    const res = await call(await ownerCookie());
    expect(res.status).toBe(500);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(await res.json()).toEqual({ error: 'internal' });
    expect(JSON.stringify(log.mock.calls)).not.toContain('ghp_secret');
  });

  it('ignores invalid OWNER_REPOS entries and logs them without their value', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubEnv('OWNER_REPOS', 'someone/..,secret-thing');
    fetchDependabotAlerts.mockResolvedValue({ alerts: [] });
    fetchOwnerRepos.mockResolvedValue({ repos: [], skipped: 0 });
    const res = await call(await ownerCookie());
    expect(res.status).toBe(200);
    expect(fetchOwnerRepos).toHaveBeenCalledWith([]);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/someone|secret-thing/);
  });
});
