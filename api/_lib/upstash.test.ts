import { afterEach, describe, expect, it, vi } from 'vitest';
import { pipeline, readOutages, UpstashError, upstashConfigured } from './upstash';

// Fake values only: the real ones only ever live in Vercel's environment.
const url = 'https://upstash.example.test';
const token = 'test-readonly-token';

const answer = (body: unknown, status = 200) =>
  vi.fn<typeof globalThis.fetch>(() => Promise.resolve(Response.json(body, { status })));

async function failure(promise: Promise<unknown>): Promise<UpstashError> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(UpstashError);
  const e = error as UpstashError;
  // Never the token, the URL nor the original error.
  expect(e.message).not.toContain(token);
  expect(e.message).not.toContain('upstash.example');
  expect(e.cause).toBeUndefined();
  return e;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('pipeline', () => {
  it('sends every command in one POST to /pipeline, the token in Authorization only', async () => {
    const fetch = answer([{ result: ['10', '9'] }, { result: [null, null] }]);
    const results = await pipeline(
      [
        ['HMGET', 'uptime:a:2026-12-26', 'checks', 'ok'],
        ['HMGET', 'uptime:b:2026-12-26', 'checks', 'ok'],
      ],
      { fetch, url: `${url}/`, token },
    );
    expect(results).toEqual([
      ['10', '9'],
      [null, null],
    ]);
    expect(fetch).toHaveBeenCalledTimes(1);
    const [target, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(target).toBe(`${url}/pipeline`);
    expect(target).not.toContain(token);
    expect(init.method).toBe('POST');
    expect(init.redirect).toBe('error');
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${token}`);
    expect(JSON.parse(init.body as string)).toEqual([
      ['HMGET', 'uptime:a:2026-12-26', 'checks', 'ok'],
      ['HMGET', 'uptime:b:2026-12-26', 'checks', 'ok'],
    ]);
  });

  it('reads the read-only variables by default', async () => {
    vi.stubEnv('UPSTASH_REDIS_REST_URL', url);
    vi.stubEnv('UPSTASH_REDIS_REST_READONLY_TOKEN', token);
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'write-token-never-used');
    const fetch = answer([{ result: 'PONG' }]);
    await pipeline([['PING']], { fetch });
    const [, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${token}`);
  });

  it('gives null for a command Upstash answers with an error', async () => {
    const fetch = answer([{ result: ['1', '1'] }, { error: 'WRONGTYPE' }]);
    expect(await pipeline([['A'], ['B']], { fetch, url, token })).toEqual([['1', '1'], null]);
  });

  it('throws a generic error on HTTP 500, without Upstash text', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() =>
      Promise.resolve(new Response(`bad token ${token}`, { status: 500 })),
    );
    const error = await failure(pipeline([['A']], { fetch, url, token }));
    expect(error.message).toBe('upstash: HTTP 500');
  });

  it('throws a generic error when the request fails or times out', async () => {
    const down = vi.fn<typeof globalThis.fetch>(() =>
      Promise.reject(new TypeError(`fetch failed ${url} ${token}`)),
    );
    expect((await failure(pipeline([['A']], { fetch: down, url, token }))).message).toBe(
      'upstash: request failed',
    );

    const hang = vi.fn<typeof globalThis.fetch>(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'));
          });
        }),
    );
    expect(
      (await failure(pipeline([['A']], { fetch: hang, url, token, timeoutMs: 5 }))).message,
    ).toBe('upstash: timeout');
  });

  it('throws on an answer that is not one entry per command', async () => {
    await failure(pipeline([['A'], ['B']], { fetch: answer([{ result: 1 }]), url, token }));
    await failure(pipeline([['A']], { fetch: answer({ result: 1 }), url, token }));
  });

  it('refuses to run without a token or with a URL that is not plain https', async () => {
    const fetch = answer([]);
    await failure(pipeline([['A']], { fetch, url, token: '  ' }));
    for (const bad of [
      'http://upstash.example.test',
      'https://user:pass@upstash.example.test',
      'https://upstash.example.test/?x=1',
      'not a url',
      '',
    ])
      expect((await failure(pipeline([['A']], { fetch, url: bad, token }))).message).toBe(
        'upstash: not configured',
      );
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('upstashConfigured', () => {
  it('needs both variables', () => {
    expect(upstashConfigured({ url, token })).toBe(true);
    expect(upstashConfigured({ url, token: '' })).toBe(false);
    expect(upstashConfigured({ url: '', token })).toBe(false);
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('UPSTASH_REDIS_REST_READONLY_TOKEN', '');
    expect(upstashConfigured()).toBe(false);
  });
});

describe('readOutages', () => {
  const outage = (start: string, end: string) => JSON.stringify({ start, end });

  it('reads every site list in one LRANGE pipeline, read-only, the token in Authorization', async () => {
    const fetch = answer([
      { result: [outage('2026-12-20T10:00:00Z', '2026-12-20T10:12:00Z')] },
      { result: [] },
    ]);
    const result = await readOutages(['portfolio', 'pokemmo'], { fetch, url, token });
    expect(result).toEqual({
      outages: [
        {
          siteId: 'portfolio',
          start: '2026-12-20T10:00:00.000Z',
          end: '2026-12-20T10:12:00.000Z',
        },
      ],
      partial: false,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [target, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(target).toBe(`${url}/pipeline`);
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${token}`);
    expect(JSON.parse(init.body as string)).toEqual([
      ['LRANGE', 'outages:portfolio', '0', '99'],
      ['LRANGE', 'outages:pokemmo', '0', '99'],
    ]);
  });

  it('drops malformed entries: not JSON, missing or invalid dates, end before start', async () => {
    const fetch = answer([
      {
        result: [
          'not json',
          JSON.stringify({ start: '2026-12-20T10:00:00Z' }),
          JSON.stringify({ start: 'hier', end: '2026-12-20T10:00:00Z' }),
          outage('2026-12-20T10:00:00Z', '2026-12-20T09:00:00Z'),
          JSON.stringify([1, 2]),
          42,
          'x'.repeat(300),
          outage('2026-12-21T08:00:00Z', '2026-12-21T08:00:30Z'),
        ],
      },
    ]);
    const { outages } = await readOutages(['portfolio'], { fetch, url, token });
    expect(outages).toEqual([
      { siteId: 'portfolio', start: '2026-12-21T08:00:00.000Z', end: '2026-12-21T08:00:30.000Z' },
    ]);
  });

  it('says partial when the list of one site could not be read', async () => {
    const fetch = answer([{ error: 'WRONGTYPE' }, { result: [] }]);
    expect(await readOutages(['portfolio', 'pokemmo'], { fetch, url, token })).toEqual({
      outages: [],
      partial: true,
    });
  });

  it('still reads the other site when one answers WRONGTYPE', async () => {
    const fetch = answer([
      { error: 'WRONGTYPE Operation against a key holding the wrong kind of value' },
      { result: [outage('2026-12-21T08:00:00Z', '2026-12-21T08:10:00Z')] },
    ]);
    expect(await readOutages(['portfolio', 'pokemmo'], { fetch, url, token })).toEqual({
      outages: [
        { siteId: 'pokemmo', start: '2026-12-21T08:00:00.000Z', end: '2026-12-21T08:10:00.000Z' },
      ],
      partial: true,
    });
  });

  it('accepts a full ISO date with an offset, and gives it back in UTC', async () => {
    const fetch = answer([
      { result: [outage('2026-12-20T11:00:00+01:00', '2026-12-20T11:30:00.500+01:00')] },
    ]);
    const { outages } = await readOutages(['portfolio'], { fetch, url, token });
    expect(outages).toEqual([
      { siteId: 'portfolio', start: '2026-12-20T10:00:00.000Z', end: '2026-12-20T10:30:00.500Z' },
    ]);
  });

  it('accepts what Date.toISOString() writes, and keeps its milliseconds', async () => {
    const start = new Date(Date.UTC(2026, 11, 20, 10, 0, 0, 7)).toISOString();
    const end = new Date(Date.UTC(2026, 11, 20, 10, 12, 0, 123)).toISOString();
    expect([start, end]).toEqual(['2026-12-20T10:00:00.007Z', '2026-12-20T10:12:00.123Z']);
    const fetch = answer([{ result: [outage(start, end)] }]);
    const { outages } = await readOutages(['portfolio'], { fetch, url, token });
    expect(outages).toEqual([{ siteId: 'portfolio', start, end }]);
  });

  it('rejects a bare date, a date without a zone and formats that are not ISO', async () => {
    const valid = '2026-12-20T10:00:00Z';
    for (const bad of [
      '2026-12-20',
      '2026-12-20T09:00:00',
      '2026-12-20T09:00Z',
      '2026-12-20 09:00:00Z',
      'Dec 20 2026',
      'Sun, 20 Dec 2026 09:00:00 GMT',
      '1798290000000',
    ]) {
      const fetch = answer([{ result: [outage(bad, valid), outage('2026-12-20T09:00:00Z', bad)] }]);
      expect((await readOutages(['portfolio'], { fetch, url, token })).outages).toEqual([]);
    }
  });

  it('keeps an entry of 200 characters and rejects one of 201', async () => {
    // A valid outage padded with an extra field, so only the length differs.
    const padded = (length: number) => {
      const base = JSON.stringify({
        start: '2026-12-20T10:00:00Z',
        end: '2026-12-20T10:05:00Z',
        pad: '',
      });
      const entry = base.replace('"pad":""', `"pad":"${'x'.repeat(length - base.length)}"`);
      expect(entry).toHaveLength(length);
      return entry;
    };
    const fetch = answer([{ result: [padded(200), padded(201)] }]);
    const { outages } = await readOutages(['portfolio'], { fetch, url, token });
    expect(outages).toHaveLength(1);
  });

  it('throws a generic UpstashError on HTTP 500, without the token', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() =>
      Promise.resolve(new Response(`bad ${token}`, { status: 500 })),
    );
    expect((await failure(readOutages(['portfolio'], { fetch, url, token }))).message).toBe(
      'upstash: HTTP 500',
    );
  });
});
