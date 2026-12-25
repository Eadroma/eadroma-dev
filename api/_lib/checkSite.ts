import type { SiteStatus } from '../../src/types/status.js';

/** Longest wait for one site, redirect and GET fallback included. */
export const TIMEOUT_MS = 5_000;
/** An answer slower than this is `slow`, not `up`. */
export const SLOW_MS = 1_000;

export type SiteCheck = Pick<SiteStatus, 'state' | 'httpStatus' | 'ms'> & {
  state: 'up' | 'slow' | 'down';
};

export interface CheckOptions {
  fetch?: typeof fetch;
  timeoutMs?: number;
  /** Clock in milliseconds, injected by the tests. */
  now?: () => number;
}

/**
 * HEAD (GET when the server answers 405) to https://<host>/, 5 s in all. Never throws.
 *
 * Redirects (the first answer is a 3xx):
 * - to https on the same host and port: followed once;
 * - to another host, scheme or port: never requested (no SSRF); the site answers, it just sends
 *   elsewhere, so `up` or `slow` with the 3xx as `httpStatus`;
 * - without a usable Location header: `down` with the code received;
 * - another 3xx after the followed one, whatever its target: `down` with that code (too many
 *   redirects, or a loop), never requested.
 */
export async function checkSite(host: string, options: CheckOptions = {}): Promise<SiteCheck> {
  const doFetch = options.fetch ?? fetch;
  const now = options.now ?? (() => performance.now());
  const start = now();
  // Only a bare host from src/config/sites.ts: anything that would change the target is refused.
  let url: URL;
  try {
    url = new URL(`https://${host}/`);
  } catch {
    return { state: 'down' };
  }
  if (url.hostname !== host || url.port !== '') return { state: 'down' };

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, options.timeoutMs ?? TIMEOUT_MS);

  const request = async (target: URL): Promise<Response> => {
    const init = { redirect: 'manual', signal: controller.signal } as const;
    const head = await doFetch(target, { ...init, method: 'HEAD' });
    if (head.status !== 405) return head;
    const get = await doFetch(target, { ...init, method: 'GET' });
    // Only the status matters: don't download the page.
    await get.body?.cancel().catch(() => undefined);
    return get;
  };

  const result = (httpStatus: number, forced?: 'down'): SiteCheck => {
    const ms = elapsed(start, now);
    if (forced ?? (httpStatus < 200 || httpStatus >= 400)) return { state: 'down', httpStatus, ms };
    return { state: ms > SLOW_MS ? 'slow' : 'up', httpStatus, ms };
  };

  try {
    let response = await request(url);
    if (isRedirect(response.status)) {
      const next = redirectTarget(response, url);
      if (next === null) return result(response.status, 'down');
      if (next !== 'elsewhere') {
        response = await request(next);
        if (isRedirect(response.status)) return result(response.status, 'down');
      }
    }
    return result(response.status);
  } catch {
    // Timeout or network error: nothing answered.
    return { state: 'down' };
  } finally {
    clearTimeout(timer);
  }
}

const isRedirect = (status: number) => status >= 300 && status < 400;

/**
 * The redirect's target when it stays on https and on the same host and port; `elsewhere` when
 * it leaves them (never requested); null without a usable Location header.
 */
function redirectTarget(response: Response, from: URL): URL | 'elsewhere' | null {
  const location = response.headers.get('location');
  if (!location) return null;
  try {
    const next = new URL(location, from);
    return next.protocol === 'https:' && next.host === from.host ? next : 'elsewhere';
  } catch {
    return null;
  }
}

function elapsed(start: number, now: () => number): number {
  return Math.max(0, Math.round(now() - start));
}
