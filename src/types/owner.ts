/**
 * Contract of GET /api/owner, shared by api/owner.ts and src/components/OwnerPanel.tsx. Private:
 * only ever sent to the signed-in owner, with `Cache-Control: private, no-store`. This file holds
 * shapes only, never a repository name (it ends up in the bundle).
 */
import type { RepoStatus } from './status';

/** Dependabot's severities, most serious first. */
export const SEVERITIES = ['critical', 'high', 'medium', 'low'] as const;
export type Severity = (typeof SEVERITIES)[number];

/** Open Dependabot alerts of one repository. Repositories without any are left out. */
export interface DependabotSummary {
  /** `owner/name`, from the server's config (never taken from GitHub's answer). */
  fullName: string;
  /** Open alerts read; with `more`, at least this many. */
  total: number;
  /** True when GitHub has more open alerts than one page (100). */
  more?: boolean;
  bySeverity: Record<Severity, number>;
  /** Affected package names, sorted, without duplicates, at most `MAX_PACKAGES`. */
  packages: string[];
}

export const MAX_PACKAGES = 10;

/**
 * Why a part is missing. `forbidden`: GitHub refused (the token lacks « Dependabot alerts: read »
 * or access to a repository). `unavailable`: GitHub did not answer, or no token is set.
 */
export const OWNER_ERRORS = ['forbidden', 'unavailable'] as const;
export type OwnerError = (typeof OWNER_ERRORS)[number];

/** A repository of OWNER_REPOS: the public status, plus whether GitHub reports it private. */
export interface OwnerRepoStatus extends RepoStatus {
  isPrivate: boolean;
}

/**
 * One outage of a site, as the Discord bot logged it (Upstash `outages:<site>`), once it is over.
 * Private: only in /api/owner, never in /api/status nor /api/history.
 */
export interface Outage {
  /** `SiteConfig.id` of a `live` site. */
  siteId: string;
  /** ISO 8601 time the site stopped answering. */
  start: string;
  /** ISO 8601 time it answered again; never before `start`. */
  end: string;
}

/** Days of outage log in /api/owner, today included. */
export const OUTAGE_DAYS = 30;

export interface OwnerResponse {
  /** ISO 8601 time GitHub was asked. */
  checkedAt: string;
  /**
   * Repositories with open alerts, most serious first: worst severity, then number of alerts,
   * then config order (public config first, then OWNER_REPOS).
   */
  alerts: DependabotSummary[];
  /** Set when the alerts of at least one repository could not be read: `alerts` is partial. */
  alertsError?: OwnerError;
  /** The repositories of OWNER_REPOS, in its order. */
  repos: OwnerRepoStatus[];
  /**
   * `forbidden`: GitHub left out at least one repository (the token cannot read it), `repos` is
   * partial. `unavailable`: GitHub did not answer, `repos` is empty.
   */
  reposError?: OwnerError;
  /**
   * Outages that ended within the last `OUTAGE_DAYS` days, most recent first (by start). Empty
   * with `outagesError` when the log could not be read.
   */
  outages: Outage[];
  /**
   * `unavailable`: the outage log (Upstash) is not configured or did not answer; `outages` may be
   * partial. A generic code only, never Upstash's own text.
   */
  outagesError?: OwnerError;
}
