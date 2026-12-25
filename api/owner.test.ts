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
    fetchOwnerRepos.mockResolvedValue([privateRepo]);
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

  it('answers a generic 500, uncached, on an unexpected error', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fetchDependabotAlerts.mockRejectedValue(new Error('token ghp_secret leaked in message'));
    fetchOwnerRepos.mockResolvedValue([]);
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
    fetchOwnerRepos.mockResolvedValue([]);
    const res = await call(await ownerCookie());
    expect(res.status).toBe(200);
    expect(fetchOwnerRepos).toHaveBeenCalledWith([]);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/someone|secret-thing/);
  });
});
