import React from 'react';
import { useTranslation } from 'react-i18next';
import { TriangleAlert } from 'lucide-react';
import type { RepoConfig } from '@/config/types';
import type { SiteView } from '@/lib/sortSites';
import type { CiState, RepoStatus } from '@/types/status';
import { formatExact, formatRelative } from '@/lib/relativeTime';

interface RepoTableProps {
  /** The configured repositories, in config order: their names show while loading. */
  repos: RepoConfig[];
  /** Null while loading. */
  statuses: RepoStatus[] | null;
  /** From sortSites: a site gets a link unless it is soon, as on its card. */
  sites: SiteView[];
  /** GitHub did not answer (api/status `stale`): the repositories are unknown. */
  stale?: boolean;
  now: Date;
}

const ciDots: Record<CiState, string> = {
  success: 'bg-online',
  failure: 'bg-destructive',
  pending: 'bg-idle',
  none: 'bg-soon',
};

const dot = 'size-2.5 shrink-0 rounded-full';
// language.color comes from GitHub: only a plain #rrggbb reaches `style`, else a neutral token.
const HEX = /^#[0-9a-f]{6}$/i;
const skeleton = (
  <span aria-hidden="true" className="block h-3.5 w-24 animate-pulse rounded bg-secondary" />
);
// At 360 px, as in mockup A: name and CI on one line, the PRs below; commit and site hidden.
// From 640 to 767 px the five columns do not fit: the site stays hidden, its card links to it.
const cell = 'h-12 px-4 py-0.5 max-sm:h-auto max-sm:p-0';

const RepoTable: React.FC<RepoTableProps> = ({ repos, statuses, sites, stale = false, now }) => {
  const { t, i18n } = useTranslation();
  const lng = i18n.resolvedLanguage ?? 'en';
  const byName = new Map(statuses?.map((status) => [status.fullName, status]));
  // Loading (statuses null): a gray block. Loaded, but nothing about this repository (GitHub did
  // not answer, or left it out): a dash, never a skeleton that spins forever.
  const missing =
    statuses === null ? (
      skeleton
    ) : (
      <>
        <span aria-hidden="true" className="text-muted-foreground">
          —
        </span>
        <span className="sr-only">{t('home.repos.notAvailable')}</span>
      </>
    );
  // api/status sets stale when GitHub did not answer; the rows come from the config and stay.
  const notice = stale && (
    <p
      role="status"
      className="mb-2 flex min-h-11 items-center gap-2 rounded-[10px] bg-card px-4 py-2 font-semibold text-idle-text"
    >
      <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
      {t('home.repos.unavailable')}
    </p>
  );

  // No row at all: the notice alone, never an empty table.
  if (repos.length === 0) return notice || null;

  return (
    <>
      {notice}
      <div className="overflow-hidden rounded-[10px] bg-card">
        <table className="w-full border-collapse text-left text-sm" aria-busy={statuses === null}>
          <thead className="max-sm:sr-only">
            <tr className="text-xs font-semibold text-muted-foreground">
              <th scope="col" className="px-4 py-2.5 font-semibold">
                {t('home.repos.repo')}
              </th>
              <th scope="col" className="px-4 py-2.5 font-semibold">
                {t('home.repos.ci')}
              </th>
              <th scope="col" className="px-4 py-2.5 font-semibold">
                {t('home.repos.prs')}
              </th>
              <th scope="col" className="px-4 py-2.5 font-semibold max-sm:hidden">
                {t('home.repos.lastCommit')}
              </th>
              <th scope="col" className="px-4 py-2.5 font-semibold max-md:hidden">
                {t('home.repos.site')}
              </th>
            </tr>
          </thead>
          <tbody>
            {repos.map((repo) => {
              const fullName = `${repo.owner}/${repo.name}`;
              const status = byName.get(fullName);
              const site = sites.find((s) => s.config.id === (status?.siteId ?? repo.siteId));
              const commitDate = status ? new Date(status.lastCommitAt) : null;
              return (
                <tr
                  key={fullName}
                  className="border-t border-border max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-x-3 max-sm:gap-y-1 max-sm:px-4 max-sm:py-3"
                >
                  <th scope="row" className={`${cell} font-semibold`}>
                    <span className="flex min-w-0 items-center gap-2">
                      {status?.language ? (
                        <span
                          className={`${dot} ring-1 ring-muted-foreground/30 ${
                            status.language.color && HEX.test(status.language.color)
                              ? ''
                              : 'bg-soon'
                          }`}
                          style={
                            status.language.color && HEX.test(status.language.color)
                              ? { backgroundColor: status.language.color }
                              : undefined
                          }
                          title={status.language.name}
                        >
                          <span className="sr-only">
                            {t('home.repos.language', { name: status.language.name })}
                          </span>
                        </span>
                      ) : (
                        <span
                          aria-hidden="true"
                          className={`${dot} ring-1 ring-muted-foreground/30`}
                        />
                      )}
                      {/* ::after makes the target 44 px high without making the row taller. */}
                      <a
                        href={`https://github.com/${fullName}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="relative min-w-0 break-words rounded-md text-foreground after:absolute after:-inset-x-2 after:-inset-y-3 hover:underline focus-visible:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      >
                        {repo.name}
                      </a>
                    </span>
                  </th>
                  <td className={`${cell} max-sm:justify-self-end`}>
                    {status ? (
                      <span className="flex items-center gap-1.5">
                        <span aria-hidden="true" className={`${dot} ${ciDots[status.ci]}`} />
                        {t(`home.repos.state.${status.ci}`)}
                      </span>
                    ) : (
                      missing
                    )}
                  </td>
                  <td
                    className={`${cell} text-muted-foreground max-sm:col-span-2 max-sm:text-[13px]`}
                  >
                    {status ? t('home.repos.openPrs', { count: status.openPrs }) : missing}
                  </td>
                  <td className={`${cell} text-muted-foreground max-sm:hidden`}>
                    {commitDate ? (
                      <time dateTime={status?.lastCommitAt} title={formatExact(commitDate, lng)}>
                        {formatRelative(commitDate, now, lng)}
                      </time>
                    ) : (
                      missing
                    )}
                  </td>
                  <td className={`${cell} max-md:hidden`}>
                    {site ? (
                      site.state !== 'soon' ? (
                        <a
                          href={`https://${site.config.host}/`}
                          className="inline-flex min-h-11 items-center rounded-md font-mono text-[13px] text-link hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        >
                          {site.config.host}
                        </a>
                      ) : (
                        <span className="font-mono text-[13px] text-muted-foreground">
                          {site.config.host}
                        </span>
                      )
                    ) : (
                      <>
                        <span aria-hidden="true" className="text-muted-foreground">
                          —
                        </span>
                        <span className="sr-only">{t('home.repos.noSite')}</span>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
};

export default RepoTable;
