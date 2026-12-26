import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sites } from '../src/config/sites';
import { HISTORY_DAYS, type HistoryResponse } from '../src/types/history';
import { CACHE_CONTROL, dailyPercent, GET, lastDays, STALE_CACHE_CONTROL } from './history';

// Fake values only: the real ones only ever live in Vercel's environment.
const url = 'https://upstash.example.test';
const token = 'test-readonly-token';
const live = sites.filter((s) => s.state === 'live');
// 00:30 UTC: still 2026-12-25 in some time zones west of UTC, already the 26th in UTC.
const NOW = new Date('2026-12-26T00:30:00Z');

/** A pipeline answer: `entry(site, dayIndex)` gives the HMGET result of that site and day. */
function pipelineAnswer(entry: (siteId: string, day: number) => unknown) {
  return live.flatMap((site) =>
    Array.from({ length: HISTORY_DAYS }, (_, d) => ({ result: entry(site.id, d) })),
  );
}

function stubFetch(response: () => Response | Promise<Response>) {
  const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(response()));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

async function body(): Promise<{ response: Response; data: HistoryResponse }> {
  const response = await GET();
  return { response, data: (await response.json()) as HistoryResponse };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  vi.stubEnv('UPSTASH_REDIS_REST_URL', url);
  vi.stubEnv('UPSTASH_REDIS_REST_READONLY_TOKEN', token);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('lastDays', () => {
  it('gives 30 UTC days, oldest first, ending today', () => {
    const days = lastDays(NOW);
    expect(days).toHaveLength(30);
    expect(days[0]).toBe('2026-11-27');
    expect(days.at(-1)).toBe('2026-12-26');
  });

  it('keeps the UTC day up to its last millisecond', () => {
    const days = lastDays(new Date('2026-12-26T23:59:59.999Z'));
    expect(days[0]).toBe('2026-11-27');
    expect(days.at(-1)).toBe('2026-12-26');
    expect(lastDays(new Date('2026-12-27T00:00:00.000Z')).at(-1)).toBe('2026-12-27');
  });

  it('counts 29 February in a leap year, and not in other years', () => {
    expect(lastDays(new Date('2028-03-01T12:00:00Z'), 3)).toEqual([
      '2028-02-28',
      '2028-02-29',
      '2028-03-01',
    ]);
    expect(lastDays(new Date('2028-02-29T23:59:59.999Z'), 2)).toEqual(['2028-02-28', '2028-02-29']);
    expect(lastDays(new Date('2027-03-01T00:00:00Z'), 2)).toEqual(['2027-02-28', '2027-03-01']);
    expect(lastDays(new Date('2028-03-15T00:00:00Z'))).toHaveLength(30);
    expect(lastDays(new Date('2028-03-15T00:00:00Z'))).toContain('2028-02-29');
  });

  it('crosses months and years in UTC', () => {
    expect(lastDays(new Date('2027-01-01T23:59:59Z'), 3)).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
    ]);
  });
});

describe('dailyPercent', () => {
  it('rounds down to one decimal, from 0 to 100: 100 only without any failure', () => {
    expect(dailyPercent(['288', '288'])).toBe(100);
    expect(dailyPercent(['2000', '1999'])).toBe(99.9);
    expect(dailyPercent(['100000', '99999'])).toBe(99.9);
    expect(dailyPercent(['288', '287'])).toBe(99.6);
    expect(dailyPercent(['3', '1'])).toBe(33.3);
    expect(dailyPercent(['3', '2'])).toBe(66.6);
    expect(dailyPercent(['100', '29'])).toBe(29);
    expect(dailyPercent(['3', '0'])).toBe(0);
    expect(dailyPercent(['3', null])).toBe(0);
  });

  it('gives null for a day without checks or with values that are not counts', () => {
    for (const result of [
      [null, null],
      ['0', '0'],
      ['5', '6'],
      ['-1', '0'],
      ['1.5', '1'],
      ['abc', '1'],
      [10, 9],
      null,
      'x',
      ['1'],
    ])
      expect(dailyPercent(result)).toBeNull();
  });
});

describe('GET /api/history', () => {
  it('reads 30 full days of every live site in one pipeline request', async () => {
    const fetch = stubFetch(() => Response.json(pipelineAnswer(() => ['288', '288'])));
    const { response, data } = await body();

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe(
      'public, s-maxage=3600, stale-while-revalidate=7200',
    );
    expect(CACHE_CONTROL).toBe(response.headers.get('cache-control'));
    expect(response.headers.get('content-type')).toMatch(/^application\/json/);

    expect(fetch).toHaveBeenCalledTimes(1);
    const [target, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(target).toBe(`${url}/pipeline`);
    const commands = JSON.parse(init.body as string) as string[][];
    expect(commands).toHaveLength(live.length * 30);
    expect(commands[0]).toEqual(['HMGET', `uptime:${live[0].id}:2026-11-27`, 'checks', 'ok']);
    expect(commands.at(-1)).toEqual([
      'HMGET',
      `uptime:${live.at(-1)?.id}:2026-12-26`,
      'checks',
      'ok',
    ]);
    // Read only: no other command, no outage log.
    expect(commands.every((c) => c[0] === 'HMGET' && c[1].startsWith('uptime:'))).toBe(true);

    expect(data.days).toEqual(lastDays(NOW));
    expect(data.sites.map((s) => s.id)).toEqual(live.map((s) => s.id));
    for (const site of data.sites) expect(site.daily).toEqual(Array(30).fill(100));
    expect(data.stale).toBeUndefined();
    expect(Object.keys(data).sort()).toEqual(['days', 'sites']);
  });

  it('gives null for missing days and keeps the others', async () => {
    stubFetch(() =>
      Response.json(
        pipelineAnswer((_, d) => (d < 20 ? [null, null] : d === 29 ? ['4', '3'] : ['10', '10'])),
      ),
    );
    const { data } = await body();
    const daily = data.sites[0].daily;
    expect(daily.slice(0, 20)).toEqual(Array(20).fill(null));
    expect(daily.slice(20, 29)).toEqual(Array(9).fill(100));
    expect(daily[29]).toBe(75);
    expect(data.stale).toBeUndefined();
  });

  it('Upstash in 500: 200 with only null and stale, logged without the token', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    stubFetch(() => new Response(`invalid token ${token}`, { status: 500 }));
    const { response, data } = await body();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('public, s-maxage=60');
    expect(STALE_CACHE_CONTROL).toBe(response.headers.get('cache-control'));
    expect(data.stale).toBe(true);
    expect(data.days).toHaveLength(30);
    for (const site of data.sites) expect(site.daily).toEqual(Array(30).fill(null));
    expect(error).toHaveBeenCalledWith('upstash: HTTP 500');
    expect(JSON.stringify(error.mock.calls)).not.toContain(token);
  });

  it('Upstash unreachable: stale, logged without the URL or the token', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError(`fetch failed ${url} Bearer ${token}`))),
    );
    const { response, data } = await body();
    expect(data.stale).toBe(true);
    expect(response.headers.get('cache-control')).toBe(STALE_CACHE_CONTROL);
    const logged = JSON.stringify(error.mock.calls);
    expect(logged).not.toContain(token);
    expect(logged).not.toContain('upstash.example');
  });

  it('no variable configured: stale, Upstash never called', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('UPSTASH_REDIS_REST_READONLY_TOKEN', '');
    const fetch = stubFetch(() => Response.json([]));
    const { response, data } = await body();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe(STALE_CACHE_CONTROL);
    expect(fetch).not.toHaveBeenCalled();
    expect(data.stale).toBe(true);
    expect(data.sites.map((s) => s.id)).toEqual(live.map((s) => s.id));
    for (const site of data.sites) expect(site.daily).toEqual(Array(30).fill(null));
    expect(warn).toHaveBeenCalledWith('upstash: history is not configured');
  });

  it('only the write token set: not configured, the write token never sent', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubEnv('UPSTASH_REDIS_REST_READONLY_TOKEN', '');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'write-token-never-used');
    const fetch = stubFetch(() => Response.json([]));
    const { data } = await body();
    expect(fetch).not.toHaveBeenCalled();
    expect(data.stale).toBe(true);
  });
});
