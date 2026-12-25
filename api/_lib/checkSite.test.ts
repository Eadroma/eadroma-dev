import { describe, expect, it, vi } from 'vitest';
import { checkSite } from './checkSite';

type Answer = { status: number; location?: string } | 'hang' | 'fail';

/** A fetch that answers in order and records every request; `hang` waits for the abort. */
function fakeFetch(...answers: Answer[]) {
  return vi.fn((_input: string | URL | Request, init?: RequestInit) => {
    const answer = answers.shift();
    if (answer === undefined) throw new Error('unexpected request');
    if (answer === 'fail') return Promise.reject(new TypeError('fetch failed'));
    if (answer === 'hang')
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('aborted', 'AbortError'));
        });
      });
    const headers = answer.location ? { location: answer.location } : undefined;
    return Promise.resolve(
      new Response(answer.status === 204 || answer.status < 200 ? null : '', {
        status: answer.status,
        headers,
      }),
    );
  });
}

/** A clock that returns these times in order, then the last one. */
const clock = (...times: number[]) => {
  let i = 0;
  return () => times[Math.min(i++, times.length - 1)] ?? 0;
};

const calls = (fetch: ReturnType<typeof fakeFetch>) =>
  fetch.mock.calls.map(([url, init]) => [
    url instanceof Request ? url.url : url.toString(),
    init?.method,
  ]);

describe('checkSite', () => {
  it('is up on a fast 200, with a HEAD to https://<host>/', async () => {
    const fetch = fakeFetch({ status: 200 });
    const result = await checkSite('portfolio.eadroma.dev', { fetch, now: clock(0, 184) });
    expect(result).toEqual({ state: 'up', httpStatus: 200, ms: 184 });
    expect(calls(fetch)).toEqual([['https://portfolio.eadroma.dev/', 'HEAD']]);
    expect(fetch.mock.calls[0]?.[1]?.redirect).toBe('manual');
  });

  it('is slow on a 200 after more than 1 s', async () => {
    const fetch = fakeFetch({ status: 200 });
    const result = await checkSite('portfolio.eadroma.dev', { fetch, now: clock(0, 1500) });
    expect(result).toEqual({ state: 'slow', httpStatus: 200, ms: 1500 });
  });

  it('is down on a 503, with its code and time', async () => {
    const fetch = fakeFetch({ status: 503 });
    const result = await checkSite('portfolio.eadroma.dev', { fetch, now: clock(0, 90) });
    expect(result).toEqual({ state: 'down', httpStatus: 503, ms: 90 });
  });

  it('is down without code or time when the delay runs out', async () => {
    const fetch = fakeFetch('hang');
    const result = await checkSite('portfolio.eadroma.dev', { fetch, timeoutMs: 20 });
    expect(result).toEqual({ state: 'down' });
  });

  it('is down on a network error', async () => {
    const result = await checkSite('portfolio.eadroma.dev', { fetch: fakeFetch('fail') });
    expect(result).toEqual({ state: 'down' });
  });

  it('follows one redirect on the same host and reports the final code', async () => {
    const fetch = fakeFetch({ status: 307, location: '/fr/' }, { status: 200 });
    const result = await checkSite('portfolio.eadroma.dev', { fetch, now: clock(0, 300) });
    expect(result).toEqual({ state: 'up', httpStatus: 200, ms: 300 });
    expect(calls(fetch)).toEqual([
      ['https://portfolio.eadroma.dev/', 'HEAD'],
      ['https://portfolio.eadroma.dev/fr/', 'HEAD'],
    ]);
  });

  it('is down on a second redirect on the same host, never requested', async () => {
    const fetch = fakeFetch(
      { status: 301, location: 'https://portfolio.eadroma.dev/a' },
      { status: 301, location: 'https://portfolio.eadroma.dev/b' },
    );
    const result = await checkSite('portfolio.eadroma.dev', { fetch, now: clock(0, 50) });
    expect(result).toEqual({ state: 'down', httpStatus: 301, ms: 50 });
    expect(calls(fetch)).toEqual([
      ['https://portfolio.eadroma.dev/', 'HEAD'],
      ['https://portfolio.eadroma.dev/a', 'HEAD'],
    ]);
  });

  it('is down on a second redirect to another domain, only the first one followed', async () => {
    const fetch = fakeFetch(
      { status: 301, location: '/a' },
      { status: 302, location: 'https://evil.example.com/' },
    );
    const result = await checkSite('portfolio.eadroma.dev', { fetch, now: clock(0, 50) });
    expect(result).toEqual({ state: 'down', httpStatus: 302, ms: 50 });
    expect(calls(fetch)).toEqual([
      ['https://portfolio.eadroma.dev/', 'HEAD'],
      ['https://portfolio.eadroma.dev/a', 'HEAD'],
    ]);
  });

  it('is down when the GET fallback after a followed redirect redirects again', async () => {
    const fetch = fakeFetch(
      { status: 308, location: '/a' },
      { status: 405 },
      { status: 301, location: '/b' },
    );
    const result = await checkSite('portfolio.eadroma.dev', { fetch, now: clock(0, 50) });
    expect(result).toEqual({ state: 'down', httpStatus: 301, ms: 50 });
    expect(calls(fetch)).toEqual([
      ['https://portfolio.eadroma.dev/', 'HEAD'],
      ['https://portfolio.eadroma.dev/a', 'HEAD'],
      ['https://portfolio.eadroma.dev/a', 'GET'],
    ]);
  });

  it.each([
    'https://evil.example.com/',
    '//evil.example.com/',
    'https://portfolio.eadroma.dev.evil.example.com/',
    'https://budget.eadroma.dev/',
    'http://portfolio.eadroma.dev/',
    'https://portfolio.eadroma.dev:8443/',
    'http://169.254.169.254/latest/meta-data/',
  ])(
    'never requests a redirect to another host, scheme or port, and reports its 3xx: %s',
    async (location) => {
      const fetch = fakeFetch({ status: 302, location });
      const result = await checkSite('portfolio.eadroma.dev', { fetch, now: clock(0, 40) });
      expect(result).toEqual({ state: 'up', httpStatus: 302, ms: 40 });
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(calls(fetch)).toEqual([['https://portfolio.eadroma.dev/', 'HEAD']]);
    },
  );

  it('is slow on an unfollowed redirect after more than 1 s', async () => {
    const fetch = fakeFetch({ status: 301, location: 'https://evil.example.com/' });
    const result = await checkSite('portfolio.eadroma.dev', { fetch, now: clock(0, 1200) });
    expect(result).toEqual({ state: 'slow', httpStatus: 301, ms: 1200 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('is down with the code received on a redirect without a location', async () => {
    const fetch = fakeFetch({ status: 302 });
    const result = await checkSite('portfolio.eadroma.dev', { fetch, now: clock(0, 40) });
    expect(result).toEqual({ state: 'down', httpStatus: 302, ms: 40 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('falls back to GET on a 405', async () => {
    const fetch = fakeFetch({ status: 405 }, { status: 200 });
    const result = await checkSite('portfolio.eadroma.dev', { fetch, now: clock(0, 120) });
    expect(result).toEqual({ state: 'up', httpStatus: 200, ms: 120 });
    expect(calls(fetch)).toEqual([
      ['https://portfolio.eadroma.dev/', 'HEAD'],
      ['https://portfolio.eadroma.dev/', 'GET'],
    ]);
  });

  it.each(['evil.example.com/path', 'user@evil.example.com', 'portfolio.eadroma.dev:8080', ''])(
    'refuses a host that is not bare: %s',
    async (host) => {
      const fetch = fakeFetch({ status: 200 });
      expect(await checkSite(host, { fetch })).toEqual({ state: 'down' });
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it('is down without any request for a host with a port', async () => {
    const fetch = fakeFetch({ status: 200 });
    expect(await checkSite('a.eadroma.dev:8443', { fetch })).toEqual({ state: 'down' });
    expect(fetch).not.toHaveBeenCalled();
  });
});
