/**
 * Contract of GET /api/history, shared by api/history.ts and the front: the only source of truth
 * for its shape. Public and cached by the CDN for everyone: daily availability only, never the
 * outage log (owner only, eadroma-dev#28).
 */

/** Number of days in the history, today (UTC) included. */
export const HISTORY_DAYS = 30;

export interface SiteHistory {
  /** `SiteConfig.id` of a `live` site, in src/config/sites.ts order. */
  id: string;
  /**
   * Availability per day, in the order of `HistoryResponse.days`: a percentage from 0 to 100
   * (one decimal at most), or `null` for a day with no check recorded.
   */
  daily: (number | null)[];
}

export interface HistoryResponse {
  /** `HISTORY_DAYS` UTC days, `YYYY-MM-DD`, oldest first; the last one is today. */
  days: string[];
  sites: SiteHistory[];
  /** Present (true) when the store could not be read: every `daily` value is then `null`. */
  stale?: true;
}
