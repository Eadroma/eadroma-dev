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
  /**
   * Bare host, under eadroma.dev or listed in `EXTERNAL_HOSTS` (src/config/validate.ts): the only
   * hosts api/status may request (no SSRF).
   */
  host: string;
  description: Localized;
  /** The site's own color, `#rrggbb`: a data color, rendered through `style`. */
  color: string;
  state: SiteConfigState;
  /** The site's own favicon, shown on its card instead of the letter. None: the letter. */
  icon?: SiteIcon;
}

export interface SiteIcon {
  /**
   * Copy of the icon served by this site, `/site-icons/<id>/<file>.png|svg` under public/: never an
   * external URL (the CSP allows img-src 'self' only). config.test.ts checks the file exists.
   */
  src: string;
  /** Pixel art: scaled with `image-rendering: pixelated` so it stays sharp. */
  pixelated?: boolean;
}

export interface RepoConfig {
  /** GitHub owner. */
  owner: string;
  /** Repository name, as on GitHub. */
  name: string;
  /** `SiteConfig.id` of the site this repository deploys, if any. */
  siteId?: string;
  linkToGitHub?: boolean;
}
