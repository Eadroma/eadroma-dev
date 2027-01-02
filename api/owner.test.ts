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

const readOutages = vi.fn();
const upstashConfigured = vi.fn();
vi.mock('./_lib/upstash.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./_lib/upstash')>()),
  readOutages,
  upstashConfigured,
}));

const { GET, recentOutages } = await import('./owner');
const { UpstashError } = await import('./_lib/upstash');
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
  upstashConfigured.mockReturnValue(true);
  readOutages.mockResolvedValue({ outages: [], partial: false });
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
    expect(readOutages).not.toHaveBeenCalled();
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
      outages: [],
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
        outages: [],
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
      outages: [],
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
      outages: [],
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

  describe('outage log', () => {
    const NOW = new Date('2026-12-26T12:00:00Z');
    const outage = (siteId: string, start: string, end: string) => ({ siteId, start, end });
    // Unsorted, as the bot's lists come site by site.
    const stored = [
      outage('portfolio', '2026-12-20T10:00:00.000Z', '2026-12-20T10:12:00.000Z'),
      // Ended 31 days ago: out of the window.
      outage('portfolio', '2026-11-25T08:00:00.000Z', '2026-11-25T09:00:00.000Z'),
      outage('pokemmo', '2026-12-24T22:00:00.000Z', '2026-12-25T01:30:00.000Z'),
      // Started before the window, ended inside it: kept.
      outage('pokemmo', '2026-11-25T23:00:00.000Z', '2026-11-27T00:00:00.000Z'),
    ];

    const ownerBody = async () =>
      (await (await call(await ownerCookie())).json()) as {
        outages: unknown[];
        outagesError?: string;
      };

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(NOW);
      fetchDependabotAlerts.mockResolvedValue({ alerts: [] });
      fetchOwnerRepos.mockResolvedValue({ repos: [], skipped: 0 });
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });

    it('answers 401 without a session, with outages in the log, never reading them', async () => {
      readOutages.mockResolvedValue({ outages: stored, partial: false });
      for (const cookie of [
        undefined,
        `${SESSION_COOKIE}=abc.def`,
        await ownerCookie('200000000000000002'),
      ]) {
        const res = await call(cookie);
        expect(res.status).toBe(401);
        expect(res.headers.get('cache-control')).toBe('private, no-store');
        expect(await res.text()).not.toMatch(/outage|portfolio|pokemmo|2026-1/);
      }
      expect(readOutages).not.toHaveBeenCalled();
      expect(upstashConfigured).not.toHaveBeenCalled();
    });

    it('sends the outages of the last 30 days of the live sites, most recent first', async () => {
      readOutages.mockResolvedValue({ outages: stored, partial: false });
      const res = await call(await ownerCookie());
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('private, no-store');
      const body = (await res.json()) as { outages: unknown[]; outagesError?: string };
      expect(readOutages).toHaveBeenCalledWith([
        'portfolio',
        'pokemmo',
        'brumegarde',
        'scriptoria',
      ]);
      expect(body.outages).toEqual([stored[2], stored[0], stored[3]]);
      expect(body.outagesError).toBeUndefined();
    });

    it('sends an empty list when nothing broke', async () => {
      const body = await ownerBody();
      expect(body.outages).toEqual([]);
      expect(body.outagesError).toBeUndefined();
    });

    it('says unavailable, without asking Upstash, when the log is not configured', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      upstashConfigured.mockReturnValue(false);
      const body = await ownerBody();
      expect(body.outages).toEqual([]);
      expect(body.outagesError).toBe('unavailable');
      expect(readOutages).not.toHaveBeenCalled();
    });

    it('says unavailable with a generic log line when Upstash fails, never its text', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      readOutages.mockRejectedValueOnce(new UpstashError('HTTP 500'));
      let body = await ownerBody();
      expect(body).toMatchObject({ outages: [], outagesError: 'unavailable' });
      readOutages.mockRejectedValueOnce(new TypeError('failed with token upstash-secret'));
      body = await ownerBody();
      expect(body).toMatchObject({ outages: [], outagesError: 'unavailable' });
      expect(log.mock.calls).toEqual([['upstash: HTTP 500'], ['upstash: TypeError']]);
      expect(JSON.stringify(body)).not.toContain('upstash-secret');
    });

    it('keeps what it read and says unavailable when one site list failed', async () => {
      readOutages.mockResolvedValue({ outages: [stored[0]], partial: true });
      const body = await ownerBody();
      expect(body.outages).toEqual([stored[0]]);
      expect(body.outagesError).toBe('unavailable');
    });

    it('reads Upstash with the read-only token only, LRANGE only', async () => {
      const actual = await vi.importActual<typeof import('./_lib/upstash')>('./_lib/upstash');
      upstashConfigured.mockImplementation(actual.upstashConfigured);
      readOutages.mockImplementation(actual.readOutages);
      vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://upstash.example.test');
      vi.stubEnv('UPSTASH_REDIS_REST_READONLY_TOKEN', 'test-readonly-token');
      vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'test-write-token');
      const upstash = vi.fn<typeof globalThis.fetch>(() =>
        Promise.resolve(
          Response.json([
            { result: [JSON.stringify({ start: stored[0].start, end: stored[0].end })] },
            { result: [] },
            { result: [] },
            { result: [] },
          ]),
        ),
      );
      vi.stubGlobal('fetch', upstash);
      const body = await ownerBody();
      expect(body.outages).toEqual([stored[0]]);
      expect(upstash).toHaveBeenCalledTimes(1);
      const [, init] = upstash.mock.calls[0] as [string, RequestInit];
      expect((init.headers as Record<string, string>).Authorization).toBe(
        'Bearer test-readonly-token',
      );
      expect(JSON.stringify(init)).not.toContain('test-write-token');
      const commands = JSON.parse(init.body as string) as string[][];
      expect(commands.every((c) => c[0] === 'LRANGE')).toBe(true);
    });
  });
});

describe('recentOutages', () => {
  const now = new Date('2026-12-26T12:00:00Z');
  it('keeps an outage that ended exactly 30 days ago, not a millisecond more', () => {
    const at = (end: string) => ({ siteId: 'portfolio', start: '2026-11-20T00:00:00.000Z', end });
    expect(recentOutages([at('2026-11-26T12:00:00.000Z')], now)).toHaveLength(1);
    expect(recentOutages([at('2026-11-26T11:59:59.999Z')], now)).toHaveLength(0);
  });

  it('keeps both ends of the window: exactly 30 days ago and now', () => {
    const ending = (end: string) => ({
      siteId: 'portfolio',
      start: '2026-11-01T00:00:00.000Z',
      end,
    });
    expect(
      recentOutages(
        [
          ending('2026-11-26T12:00:00.000Z'), // now - 30 days: kept
          ending('2026-11-26T11:59:59.999Z'), // 1 ms earlier: dropped
          ending('2026-12-26T12:00:00.000Z'), // now: kept
        ].map((o, i) => ({ ...o, start: `2026-11-0${i + 1}T00:00:00.000Z` })),
        now,
      ).map((o) => o.end),
    ).toEqual(['2026-12-26T12:00:00.000Z', '2026-11-26T12:00:00.000Z']);
  });

  it('shows an outage logged twice (same site and start) once, the longer one', () => {
    const start = '2026-12-20T10:00:00.000Z';
    expect(
      recentOutages(
        [
          { siteId: 'portfolio', start, end: '2026-12-20T10:05:00.000Z' },
          { siteId: 'portfolio', start, end: '2026-12-20T10:12:00.000Z' },
          { siteId: 'portfolio', start, end: '2026-12-20T10:05:00.000Z' },
          { siteId: 'pokemmo', start, end: '2026-12-20T10:05:00.000Z' },
        ],
        now,
      ),
    ).toEqual([
      { siteId: 'portfolio', start, end: '2026-12-20T10:12:00.000Z' },
      { siteId: 'pokemmo', start, end: '2026-12-20T10:05:00.000Z' },
    ]);
  });

  it('orders equal starts by site config order', () => {
    const start = '2026-12-20T10:00:00.000Z';
    const end = '2026-12-20T11:00:00.000Z';
    expect(
      recentOutages(
        [
          { siteId: 'pokemmo', start, end },
          { siteId: 'portfolio', start, end },
        ],
        now,
      ).map((o) => o.siteId),
    ).toEqual(['portfolio', 'pokemmo']);
  });
});
