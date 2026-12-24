/**
 * Contract of GET /api/status, shared by api/status.ts and the front: the only source of truth for
 * its shape. Public and cached by the CDN for everyone: never anything private in it.
 */

export const SITE_STATES = ['up', 'slow', 'down', 'soon'] as const;
/** `slow`: answered, in more than 1 s. `soon`: a config `soon` site, never requested. */
export type SiteState = (typeof SITE_STATES)[number];

export const CI_STATES = ['success', 'failure', 'pending', 'none'] as const;
/** Last CI run on the default branch; `none` when the repository has no workflow. */
export type CiState = (typeof CI_STATES)[number];

export interface SiteStatus {
  /** `SiteConfig.id`: name, host, description and color come from src/config/sites.ts. */
  id: string;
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
  /** True when the last check failed and these are the previous values. */
  stale?: boolean;
  sites: SiteStatus[];
  repos: RepoStatus[];
}
