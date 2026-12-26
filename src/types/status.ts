/**
 * Contract of GET /api/status, shared by api/status.ts and the front: the only source of truth for
 * its shape. Public and cached by the CDN for everyone: never anything private in it.
 * Also read by the Discord bot discord-assistant (its list of sites to monitor): no field may be
 * removed or renamed without adapting the bot.
 */

export const SITE_STATES = ['up', 'slow', 'down', 'soon'] as const;
/** `slow`: answered, in more than 1 s. `soon`: a config `soon` site, never requested. */
export type SiteState = (typeof SITE_STATES)[number];

export const CI_STATES = ['success', 'failure', 'pending', 'none'] as const;
/** Last CI run on the default branch; `none` when the repository has no workflow. */
export type CiState = (typeof CI_STATES)[number];

export interface SiteStatus {
  /** `SiteConfig.id`: description, color and icon come from src/config/sites.ts. */
  id: string;
  /** `SiteConfig.name`, copied as is, `soon` sites included. */
  name: string;
  /** `SiteConfig.host`, copied as is, `soon` sites included. Already public (bundle, cards). */
  host: string;
  state: SiteState;
  /** Final HTTP status, after at most one redirect. Absent for `soon` or when nothing answered. */
  httpStatus?: number;
  /** Response time in milliseconds. Absent for `soon` or when nothing answered. */
  ms?: number;
}

export interface RepoStatus {
  /** `owner/name`, as in src/config/repos.ts. */
  fullName: string;
  ci: CiState;
  openPrs: number;
  /** ISO 8601 date of the last commit on the default branch. */
  lastCommitAt: string;
  /** Primary language as GitHub reports it, null when it has none. */
  language: { name: string; color: string | null } | null;
  /** `SiteConfig.id` of the linked site, from `RepoConfig.siteId`. */
  siteId?: string;
}

export interface StatusResponse {
  /** ISO 8601 time the checks ran. */
  checkedAt: string;
  /** True when GitHub did not answer: `repos` is then empty. */
  stale?: boolean;
  sites: SiteStatus[];
  repos: RepoStatus[];
}
