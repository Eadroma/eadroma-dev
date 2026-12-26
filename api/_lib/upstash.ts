/**
 * Read-only client of the Upstash Redis REST API, for the history written by the Discord bot
 * (discord-assistant#40). Key contract, as written by the bot:
 *
 *   uptime:<site>:<YYYY-MM-DD>   hash { checks, ok } (integers), one per site and UTC day,
 *                                expires after 35 days. <site> is `SiteConfig.id`.
 *   outages:<site>               list of JSON { start, end } (ISO 8601), newest first, at most
 *                                100 (LTRIM). Owner only: read by readOutages for api/owner,
 *                                never by a public route.
 *
 * This file is the only one that reads UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_READONLY_TOKEN.
 * The token only travels in the Authorization header; errors carry a generic message (HTTP status
 * at most), never the URL, Upstash's own text or the token.
 */

const TIMEOUT_MS = 5_000;

export class UpstashError extends Error {
  constructor(message: string) {
    super(`upstash: ${message}`);
    this.name = 'UpstashError';
  }
}

export interface UpstashOptions {
  fetch?: typeof fetch;
  /** Defaults to UPSTASH_REDIS_REST_URL. */
  url?: string;
  /** Defaults to UPSTASH_REDIS_REST_READONLY_TOKEN, never the write token. */
  token?: string;
  timeoutMs?: number;
}

/** A command sent in a pipeline: name and arguments, all strings. */
export type Command = readonly string[];

/** One entry of a pipeline answer: Upstash's `result`, or `null` when that command failed. */
export type PipelineResult = unknown;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** The REST endpoint, only over https with no credentials in it; anything else is not configured. */
function endpoint(value: string | undefined): string | undefined {
  if (!value?.trim()) return undefined;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return undefined;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
    return undefined;
  return url.href.replace(/\/+$/, '');
}

/** True when both variables are set (and the URL is a valid https URL). */
export function upstashConfigured(options: UpstashOptions = {}): boolean {
  const url = endpoint(options.url ?? process.env.UPSTASH_REDIS_REST_URL);
  const token = (options.token ?? process.env.UPSTASH_REDIS_REST_READONLY_TOKEN)?.trim();
  return Boolean(url && token);
}

/**
 * Runs `commands` in one pipeline request (POST <url>/pipeline) and returns one result per
 * command, in order; a command Upstash answers with an error gives `null`. Throws UpstashError when
 * not configured, on any HTTP or network failure, after the timeout, or on an unexpected body.
 */
export async function pipeline(
  commands: Command[],
  options: UpstashOptions = {},
): Promise<PipelineResult[]> {
  const url = endpoint(options.url ?? process.env.UPSTASH_REDIS_REST_URL);
  const token = (options.token ?? process.env.UPSTASH_REDIS_REST_READONLY_TOKEN)?.trim();
  if (!url || !token) throw new UpstashError('not configured');
  if (commands.length === 0) return [];

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, options.timeoutMs ?? TIMEOUT_MS);
  let body: unknown;
  try {
    const response = await (options.fetch ?? fetch)(`${url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'User-Agent': 'eadroma-dev',
      },
      body: JSON.stringify(commands),
      redirect: 'error',
      signal: controller.signal,
    });
    if (!response.ok) throw new UpstashError(`HTTP ${response.status}`);
    body = await response.json();
  } catch (error) {
    // The original error is never kept (not even as a cause): it could quote the request.
    if (error instanceof UpstashError) throw error;
    throw new UpstashError(controller.signal.aborted ? 'timeout' : 'request failed');
  } finally {
    clearTimeout(timer);
  }

  if (!Array.isArray(body) || body.length !== commands.length)
    throw new UpstashError('unexpected answer');
  return (body as unknown[]).map((entry) =>
    isRecord(entry) && 'result' in entry && !('error' in entry) ? entry.result : null,
  );
}

/** Entries the bot keeps per site (`LTRIM outages:<site> 0 99`). */
export const MAX_OUTAGES_PER_SITE = 100;

/** One logged outage, as stored by the bot, with the site it belongs to. */
export interface StoredOutage {
  siteId: string;
  start: string;
  end: string;
}

/**
 * A full ISO 8601 date and time with seconds and an explicit zone (`Z` or `±hh:mm`), as the bot
 * writes them. Checked before Date.parse, which also reads « Dec 20 2026 » or a bare date, in the
 * server's time zone for some of them.
 */
const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

/** `{ start, end }` with two full ISO dates, end not before start; anything else is dropped. */
function parseOutage(siteId: string, entry: unknown): StoredOutage | null {
  if (typeof entry !== 'string' || entry.length > 200) return null;
  let value: unknown;
  try {
    value = JSON.parse(entry);
  } catch {
    return null;
  }
  if (!isRecord(value) || typeof value.start !== 'string' || typeof value.end !== 'string')
    return null;
  if (!ISO_DATE_TIME.test(value.start) || !ISO_DATE_TIME.test(value.end)) return null;
  const start = Date.parse(value.start);
  const end = Date.parse(value.end);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null;
  return { siteId, start: new Date(start).toISOString(), end: new Date(end).toISOString() };
}

/**
 * Every logged outage of `siteIds`, read in one pipeline request (`LRANGE outages:<id> 0 99`),
 * malformed entries dropped. `partial` is true when the list of at least one site could not be
 * read. Throws UpstashError as `pipeline` does. Owner data: never call it from a public route.
 */
export async function readOutages(
  siteIds: string[],
  options: UpstashOptions = {},
): Promise<{ outages: StoredOutage[]; partial: boolean }> {
  const results = await pipeline(
    siteIds.map((id) => ['LRANGE', `outages:${id}`, '0', String(MAX_OUTAGES_PER_SITE - 1)]),
    options,
  );
  let partial = false;
  const outages = siteIds.flatMap((siteId, i) => {
    const list = results[i];
    if (!Array.isArray(list)) {
      partial = true;
      return [];
    }
    return (list as unknown[])
      .slice(0, MAX_OUTAGES_PER_SITE)
      .map((entry) => parseOutage(siteId, entry))
      .filter((outage): outage is StoredOutage => outage !== null);
  });
  return { outages, partial };
}
