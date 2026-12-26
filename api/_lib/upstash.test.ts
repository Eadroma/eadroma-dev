import { afterEach, describe, expect, it, vi } from 'vitest';
import { pipeline, UpstashError, upstashConfigured } from './upstash';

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
