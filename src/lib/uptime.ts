import { HISTORY_DAYS, type HistoryResponse } from '@/types/history';

/** One day's color: `up` 99.5 % and more, `mid` 95 % to under 99.5 %, `low` under 95 %, `none` no data. */
export type UptimeLevel = 'up' | 'mid' | 'low' | 'none';

export const UPTIME_LEVELS: readonly UptimeLevel[] = ['up', 'mid', 'low', 'none'];

export function uptimeLevel(value: number | null): UptimeLevel {
  if (value === null) return 'none';
  if (value >= 99.5) return 'up';
  if (value >= 95) return 'mid';
  return 'low';
}

/** Days per level, in UPTIME_LEVELS order: what the row's accessible sentence says. */
export function countLevels(daily: readonly (number | null)[]): Record<UptimeLevel, number> {
  const counts: Record<UptimeLevel, number> = { up: 0, mid: 0, low: 0, none: 0 };
  for (const value of daily) counts[uptimeLevel(value)] += 1;
  return counts;
}

const isPercent = (value: unknown): value is number | null =>
  value === null ||
  (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100);

/** GET /api/history as the cards use it: the UTC days, and each site's values in that order. */
export interface UptimeHistory {
  days: string[];
  sites: Map<string, (number | null)[]>;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A real UTC day written YYYY-MM-DD: 2026-13-45 or 2026-02-30 would make Intl throw later. */
function isDay(day: unknown): day is string {
  if (typeof day !== 'string' || !DAY.test(day)) return false;
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

/**
 * The daily availability of each site from GET /api/history, by `SiteConfig.id`. Null when the
 * answer is not a history, or has any `stale` other than absent or false (true, or an off-contract
 * value such as the string "true"): no row is shown then. A site whose `daily` is not HISTORY_DAYS
 * percentages (or null) is left out, and so is a later entry with an id already seen (the first one
 * wins). A site with only null is kept: the card hides its row.
 */
export function parseHistory(body: unknown): UptimeHistory | null {
  if (typeof body !== 'object' || body === null) return null;
  const { days, sites, stale } = body as Partial<Record<keyof HistoryResponse, unknown>>;
  if (stale !== undefined && stale !== false) return null;
  if (!Array.isArray(days) || days.length !== HISTORY_DAYS || !Array.isArray(sites)) return null;
  if (!(days as unknown[]).every(isDay)) return null;
  const result = new Map<string, (number | null)[]>();
  for (const site of sites as unknown[]) {
    if (typeof site !== 'object' || site === null) continue;
    const { id, daily } = site as Record<string, unknown>;
    if (typeof id !== 'string' || result.has(id)) continue;
    if (!Array.isArray(daily) || daily.length !== HISTORY_DAYS) continue;
    if (!(daily as unknown[]).every(isPercent)) continue;
    result.set(id, daily as (number | null)[]);
  }
  return { days: days as string[], sites: result };
}
