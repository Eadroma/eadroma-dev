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
 * HEAD (GET when the server answers 405) to https://<host>/. Follows at most one redirect, and
 * only to https on the same host: a redirect elsewhere is never requested (no SSRF) and counts
 * as `down` with the code received. Never throws.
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

  try {
    let response = await request(url);
    if (response.status >= 300 && response.status < 400) {
      const next = redirectTarget(response, url);
      if (!next) return { state: 'down', httpStatus: response.status, ms: elapsed(start, now) };
      response = await request(next);
    }
    const ms = elapsed(start, now);
    const httpStatus = response.status;
    if (httpStatus < 200 || httpStatus >= 400) return { state: 'down', httpStatus, ms };
    return { state: ms > SLOW_MS ? 'slow' : 'up', httpStatus, ms };
  } catch {
    // Timeout or network error: nothing answered.
    return { state: 'down' };
  } finally {
    clearTimeout(timer);
  }
}

/** The redirect's target when it stays on https and on the same host, else null. */
function redirectTarget(response: Response, from: URL): URL | null {
  const location = response.headers.get('location');
  if (!location) return null;
  try {
    const next = new URL(location, from);
    return next.protocol === 'https:' && next.host === from.host ? next : null;
  } catch {
    return null;
  }
}

function elapsed(start: number, now: () => number): number {
  return Math.max(0, Math.round(now() - start));
}
