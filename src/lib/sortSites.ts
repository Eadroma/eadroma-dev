import type { SiteConfig } from '@/config/types';
import type { SiteState, SiteStatus } from '@/types/status';

/** `unknown`: a live site the API said nothing about (still loading, or the API failed). */
export type SiteViewState = SiteState | 'unknown';

/** A configured site and what the last check found. */
export interface SiteView {
  config: SiteConfig;
  state: SiteViewState;
  httpStatus?: number;
  ms?: number;
}

// Problems first, so a down site is at the top of the page; soon sites last.
const ORDER: Record<SiteViewState, number> = { down: 0, slow: 1, up: 2, unknown: 3, soon: 4 };

/**
 * One view per configured site, sorted down, slow, up, soon; config order within. The config says
 * which sites exist (the API cannot add one); the API says their state, since it is the one that
 * applies the config (it reports a config soon site as `soon` without requesting it). A site the
 * API says nothing about is `soon` if the config says so, else `unknown`.
 */
export function sortSites(config: SiteConfig[], statuses: SiteStatus[] = []): SiteView[] {
  const byId = new Map(statuses.map((status) => [status.id, status]));
  return config
    .map((site): SiteView => {
      const status = byId.get(site.id);
      if (!status) return { config: site, state: site.state === 'soon' ? 'soon' : 'unknown' };
      if (status.state === 'soon') return { config: site, state: 'soon' };
      return { config: site, state: status.state, httpStatus: status.httpStatus, ms: status.ms };
    })
    .map((view, index) => ({ view, index }))
    .sort((a, b) => ORDER[a.view.state] - ORDER[b.view.state] || a.index - b.index)
    .map(({ view }) => view);
}
