/** A text in both site languages. */
export interface Localized {
  fr: string;
  en: string;
}

/** `live`: the site is checked. `soon`: announced, never requested. */
export type SiteConfigState = 'live' | 'soon';

export interface SiteConfig {
  /** Stable key, used by the API contract and by `RepoConfig.siteId`. */
  id: string;
  name: string;
  /** Bare host, always under eadroma.dev: the only hosts api/status may request (no SSRF). */
  host: string;
  description: Localized;
  /** The site's own color, `#rrggbb`: a data color, rendered through `style`. */
  color: string;
  state: SiteConfigState;
}

export interface RepoConfig {
  /** GitHub owner. */
  owner: string;
  /** Repository name, as on GitHub. */
  name: string;
  /** `SiteConfig.id` of the site this repository deploys, if any. */
  siteId?: string;
}
