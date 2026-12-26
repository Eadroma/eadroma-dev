import { sites } from '../src/config/sites.js';
import { HISTORY_DAYS, type HistoryResponse } from '../src/types/history.js';
import { pipeline, UpstashError, upstashConfigured } from './_lib/upstash.js';

/** Shared by everyone through the CDN: daily percentages only, never the outage log. */
export const CACHE_CONTROL = 'public, s-maxage=3600, stale-while-revalidate=7200';
/** With `stale: true` (store not configured or unreachable): cached briefly, so a fix shows soon. */
export const STALE_CACHE_CONTROL = 'public, s-maxage=60';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The last `count` UTC days, `YYYY-MM-DD`, oldest first; the last one is the day of `now`. */
export function lastDays(now: Date, count = HISTORY_DAYS): string[] {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Array.from({ length: count }, (_, i) =>
    new Date(today - (count - 1 - i) * DAY_MS).toISOString().slice(0, 10),
  );
}

const COUNT = /^\d{1,12}$/;

/**
 * Percentage of one day from the HMGET answer `[checks, ok]`: 0 to 100, one decimal at most,
 * rounded down so that 100 means no failed check at all (1999 of 2000 gives 99.9, never 100).
 * `null` when the day has no check or the values are not counts (ok above checks included).
 */
export function dailyPercent(result: unknown): number | null {
  if (!Array.isArray(result) || result.length !== 2) return null;
  const [checks, ok] = result as unknown[];
  // A missing field (no failure yet, or no success yet) reads as 0.
  const asCount = (value: unknown) =>
    value === null ? 0 : typeof value === 'string' && COUNT.test(value) ? Number(value) : NaN;
  const c = asCount(checks);
  const o = asCount(ok);
  if (!Number.isFinite(c) || !Number.isFinite(o) || c === 0 || o > c) return null;
  // Integer division (o * 1000 stays below 2^53): no floating error can round a value up or down.
  return Math.floor((o * 1000) / c) / 10;
}

/**
 * GET /api/history. Takes no input: the sites are the `live` ones of src/config/sites.ts, the days
 * the last HISTORY_DAYS UTC days. One pipeline request reads every `uptime:<site>:<day>` hash.
 * Reads the variables and the global fetch at call time. Without the variables, or when Upstash
 * fails, answers 200 with only `null` and `stale: true`, cached 60 s only (STALE_CACHE_CONTROL).
 */
export async function GET(): Promise<Response> {
  const days = lastDays(new Date());
  const live = sites.filter((site) => site.state === 'live');
  const empty = () => days.map(() => null);

  let results: unknown[] | null = null;
  if (!upstashConfigured()) {
    console.warn('upstash: history is not configured');
  } else {
    try {
      results = await pipeline(
        live.flatMap((site) =>
          days.map((day) => ['HMGET', `uptime:${site.id}:${day}`, 'checks', 'ok']),
        ),
      );
    } catch (error) {
      // UpstashError messages are generic; anything else is reduced to its name.
      console.error(
        error instanceof UpstashError
          ? error.message
          : `upstash: ${error instanceof Error ? error.name : 'unknown error'}`,
      );
    }
  }

  const body: HistoryResponse = {
    days,
    sites: live.map((site, s) => ({
      id: site.id,
      daily:
        results === null ? empty() : days.map((_, d) => dailyPercent(results[s * days.length + d])),
    })),
    ...(results === null && { stale: true }),
  };
  return new Response(JSON.stringify(body), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': results === null ? STALE_CACHE_CONTROL : CACHE_CONTROL,
    },
  });
}
