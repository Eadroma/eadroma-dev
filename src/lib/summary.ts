import type { RepoStatus } from '@/types/status';
import type { SiteView } from './sortSites';

export interface Summary {
  /** `down` when a site does not answer, `slow` when one answers slowly, else `ok`. */
  tone: 'ok' | 'slow' | 'down' | 'none';
  /** Live sites that were checked. */
  checked: number;
  /** Checked sites that answered, slow ones included. */
  answering: number;
  /** Names of the sites that answered slowly, in page order. */
  slow: string[];
  /** Names of the sites that did not answer, in page order. */
  down: string[];
  /** Repositories whose last CI run on the default branch failed. */
  ciFailures: number;
}

/** What the summary line says, from the sorted site views and the repositories. */
export function summarize(sites: SiteView[], repos: RepoStatus[]): Summary {
  const checked = sites.filter((s) => s.state === 'up' || s.state === 'slow' || s.state === 'down');
  const down = checked.filter((s) => s.state === 'down').map((s) => s.config.name);
  const slow = checked.filter((s) => s.state === 'slow').map((s) => s.config.name);
  const tone =
    checked.length === 0 ? 'none' : down.length > 0 ? 'down' : slow.length > 0 ? 'slow' : 'ok';
  return {
    tone,
    checked: checked.length,
    answering: checked.length - down.length,
    slow,
    down,
    ciFailures: repos.filter((r) => r.ci === 'failure').length,
  };
}
