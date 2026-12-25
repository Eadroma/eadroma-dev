import { afterEach, describe, expect, it, vi } from 'vitest';
import { repos } from '../src/config/repos';
import { sites } from '../src/config/sites';
import type { StatusResponse } from '../src/types/status';

const checkSite = vi.fn<(host: string) => Promise<unknown>>();
const fetchRepos = vi.fn();

vi.mock('./_lib/checkSite.js', () => ({ checkSite }));
vi.mock('./_lib/github.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./_lib/github')>()),
  fetchRepos,
}));

const { GET, CACHE_CONTROL } = await import('./status');
const { GithubError } = await import('./_lib/github');

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

const repoStatus = {
  fullName: 'Eadroma/Arkan',
  ci: 'none',
  openPrs: 0,
  lastCommitAt: '2026-09-24T08:00:00.000Z',
  language: null,
} as const;

describe('GET /api/status', () => {
  it('sends the CDN cache header and JSON', async () => {
    checkSite.mockResolvedValue({ state: 'up', httpStatus: 200, ms: 100 });
    fetchRepos.mockResolvedValue([repoStatus]);
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe(
      'public, s-maxage=300, stale-while-revalidate=600',
    );
    expect(CACHE_CONTROL).toBe(response.headers.get('cache-control'));
    expect(response.headers.get('content-type')).toMatch(/^application\/json/);
  });

  it('checks only the live config hosts and marks the others soon', async () => {
    checkSite.mockResolvedValue({ state: 'up', httpStatus: 200, ms: 100 });
    fetchRepos.mockResolvedValue([repoStatus]);
    const body = (await (await GET()).json()) as StatusResponse;
    const live = sites.filter((s) => s.state === 'live');
    expect(checkSite.mock.calls.map(([host]) => host)).toEqual(live.map((s) => s.host));
    expect(body.sites.map((s) => s.id)).toEqual(sites.map((s) => s.id));
    for (const site of body.sites) {
      const config = sites.find((s) => s.id === site.id);
      expect(site.state).toBe(config?.state === 'soon' ? 'soon' : 'up');
    }
    expect(fetchRepos).toHaveBeenCalledWith(repos);
    expect(body.repos).toEqual([repoStatus]);
    expect(body.stale).toBeUndefined();
    expect(Number.isNaN(Date.parse(body.checkedAt))).toBe(false);
  });

  it('still sends the sites when GitHub fails: repos empty, stale, no raw error', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    checkSite.mockResolvedValue({ state: 'down' });
    fetchRepos.mockRejectedValue(new GithubError('HTTP 401'));
    const response = await GET();
    const text = await response.text();
    const body = JSON.parse(text) as StatusResponse;
    expect(body.stale).toBe(true);
    expect(body.repos).toEqual([]);
    expect(body.sites).toHaveLength(sites.length);
    expect(text).not.toMatch(/401|github|credentials/i);
    expect(response.headers.get('cache-control')).toBe(CACHE_CONTROL);
    expect(error).toHaveBeenCalledWith('github: HTTP 401');
  });

  it('logs only the name of an unexpected error', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    checkSite.mockResolvedValue({ state: 'up', httpStatus: 200, ms: 1 });
    fetchRepos.mockRejectedValue(new TypeError('private detail'));
    await GET();
    expect(error).toHaveBeenCalledWith('github: TypeError');
  });

  it('checks the sites and GitHub in parallel', async () => {
    const live = sites.filter((s) => s.state === 'live');
    let started = 0;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    checkSite.mockImplementation(async () => {
      started++;
      await gate;
      return { state: 'up', httpStatus: 200, ms: 1 };
    });
    fetchRepos.mockImplementation(async () => {
      await gate;
      return [];
    });
    const pending = GET();
    // Every check and the GitHub request have started before any of them answers.
    await vi.waitFor(() => {
      expect(started).toBe(live.length);
      expect(fetchRepos).toHaveBeenCalledTimes(1);
    });
    release();
    expect((await pending).status).toBe(200);
  });

  it('reports a site whose check throws as down', async () => {
    checkSite.mockRejectedValue(new Error('boom'));
    fetchRepos.mockResolvedValue([]);
    const body = (await (await GET()).json()) as StatusResponse;
    expect(body.sites.find((s) => s.id === 'portfolio')).toEqual({
      id: 'portfolio',
      state: 'down',
    });
  });
});
