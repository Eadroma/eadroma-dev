import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RotateCw, TriangleAlert } from 'lucide-react';
import { OwnerPanel, RepoTable, SiteCard, Summary } from '@/components';
import { repos as repoConfig } from '@/config/repos';
import { sites as siteConfig } from '@/config/sites';
import { sortSites } from '@/lib/sortSites';
import { summarize } from '@/lib/summary';
import { parseHistory, type UptimeHistory } from '@/lib/uptime';
import { CI_STATES, SITE_STATES, type StatusResponse } from '@/types/status';

type Load = { kind: 'loading' } | { kind: 'ready'; data: StatusResponse } | { kind: 'error' };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/**
 * Keeps what follows the contract of src/types/status.ts and drops the rest, so one odd entry
 * cannot break the page. Null when the body is not a status at all.
 */
function parseStatus(body: unknown): StatusResponse | null {
  if (
    !isObject(body) ||
    typeof body.checkedAt !== 'string' ||
    Number.isNaN(Date.parse(body.checkedAt))
  )
    return null;
  if (!Array.isArray(body.sites) || !Array.isArray(body.repos)) return null;
  const sites = (body.sites as unknown[]).filter(
    (s): s is StatusResponse['sites'][number] =>
      isObject(s) &&
      typeof s.id === 'string' &&
      (SITE_STATES as readonly unknown[]).includes(s.state) &&
      (s.httpStatus === undefined || Number.isInteger(s.httpStatus)) &&
      (s.ms === undefined || Number.isInteger(s.ms)),
  );
  const repos = (body.repos as unknown[]).filter(
    (r): r is StatusResponse['repos'][number] =>
      isObject(r) &&
      typeof r.fullName === 'string' &&
      (CI_STATES as readonly unknown[]).includes(r.ci) &&
      Number.isInteger(r.openPrs) &&
      typeof r.lastCommitAt === 'string' &&
      !Number.isNaN(Date.parse(r.lastCommitAt)) &&
      (r.language === null ||
        (isObject(r.language) &&
          typeof r.language.name === 'string' &&
          (r.language.color === null || typeof r.language.color === 'string'))),
  );
  return { checkedAt: body.checkedAt, stale: body.stale === true, sites, repos };
}

async function fetchStatus(): Promise<StatusResponse> {
  const response = await fetch('/api/status', { headers: { accept: 'application/json' } });
  // `npm run dev` serves the front alone (index.html for every path): use the fixture there.
  // `vercel dev` and production answer JSON. The fixture never reaches the production bundle.
  if (import.meta.env.DEV && !response.headers.get('content-type')?.includes('json')) {
    return (await import('@/fixtures/status.json')).default as StatusResponse;
  }
  if (!response.ok) throw new Error(`status ${response.status}`);
  const status = parseStatus(await response.json());
  if (!status) throw new Error('invalid status');
  return status;
}

/**
 * 30 days of availability per site, read once. Null when it fails, is stale or is not JSON
 * (`npm run dev` serves the front alone): the cards then show no bars, nothing else changes.
 */
async function fetchHistory(signal: AbortSignal): Promise<UptimeHistory | null> {
  const response = await fetch('/api/history', { headers: { accept: 'application/json' }, signal });
  if (!response.ok || !response.headers.get('content-type')?.includes('json')) return null;
  return parseHistory(await response.json());
}

/** The row of one card: the shared days and that site's values, or nothing to draw. */
function uptimeOf(history: UptimeHistory | null, id: string) {
  const daily = history?.sites.get(id);
  return history && daily ? { days: history.days, daily } : undefined;
}

const sectionTitle = 'mb-3 flex items-baseline gap-2 text-lg font-bold';

const Home: React.FC = () => {
  const { t } = useTranslation();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [now, setNow] = useState(() => new Date());

  const refresh = useCallback(() => {
    setLoad({ kind: 'loading' });
    fetchStatus()
      .then((data) => {
        setNow(new Date());
        setLoad({ kind: 'ready', data });
      })
      .catch((error: unknown) => {
        console.error('GET /api/status failed', error);
        setLoad({ kind: 'error' });
      });
  }, []);

  useEffect(refresh, [refresh]);

  const [history, setHistory] = useState<UptimeHistory | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetchHistory(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setHistory(result);
      })
      .catch(() => {
        // No bars: the cards stay as they were. Nothing to tell the visitor.
      });
    return () => controller.abort();
  }, []);

  // Retry removes its own button: focus waits on the title, then lands on the new alert if the
  // retry fails again, or stays on the title if it works (never on body).
  const titleRef = useRef<HTMLHeadingElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const retried = useRef(false);
  const retry = () => {
    retried.current = true;
    titleRef.current?.focus();
    refresh();
  };
  useEffect(() => {
    if (!retried.current || load.kind === 'loading') return;
    retried.current = false;
    if (load.kind === 'error') alertRef.current?.focus();
  }, [load]);

  // "il y a 3 min" keeps counting while the page stays open.
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const data = load.kind === 'ready' ? load.data : null;
  const views = sortSites(siteConfig, data?.sites);
  // When the API fails, the portfolio card stays: visitors still find the main site.
  const shown = load.kind === 'error' ? views.filter((v) => v.config.id === 'portfolio') : views;

  return (
    <>
      <div className="mb-5 grid items-end gap-3.5 sm:mb-7 md:grid-cols-[1fr_360px] md:gap-6">
        <div>
          <h1
            ref={titleRef}
            tabIndex={-1}
            className="mb-1.5 text-[26px] leading-tight font-bold outline-none sm:text-[34px]"
          >
            {t('home.title')}
          </h1>
          <p className="text-muted-foreground">{t('home.subtitle')}</p>
        </div>
        {load.kind === 'error' ? (
          <div
            ref={alertRef}
            role="alert"
            tabIndex={-1}
            className="flex flex-col items-start gap-2 rounded-[10px] bg-card px-[18px] py-4 outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <p className="flex items-center gap-2.5 font-semibold text-destructive-text">
              <TriangleAlert aria-hidden="true" className="size-5 shrink-0" />
              {t('home.error.message')}
            </p>
            <button
              type="button"
              onClick={retry}
              className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md bg-primary px-4 font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <RotateCw aria-hidden="true" className="size-4" />
              {t('home.error.retry')}
            </button>
          </div>
        ) : (
          <Summary
            summary={data ? summarize(views, data.repos) : null}
            checkedAt={data?.checkedAt}
            stale={data?.stale}
            now={now}
          />
        )}
      </div>

      <section aria-labelledby="sites-title" aria-busy={load.kind === 'loading'} className="mb-8">
        <h2 id="sites-title" className={sectionTitle}>
          {t('home.sites.title')}
          <span className="text-[13px] font-medium text-muted-foreground">{shown.length}</span>
        </h2>
        <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-[repeat(auto-fill,minmax(250px,1fr))] sm:gap-3.5">
          {shown.map((view) => (
            <li key={view.config.id} className="grid">
              <SiteCard
                site={view}
                loading={load.kind === 'loading'}
                uptime={uptimeOf(history, view.config.id)}
              />
            </li>
          ))}
        </ul>
      </section>

      {load.kind !== 'error' && (
        <section aria-labelledby="repos-title">
          <h2 id="repos-title" className={sectionTitle}>
            {t('home.repos.title')}
            {/* Never "0": with no repository, the table shows its notice or nothing. */}
            {repoConfig.length > 0 && (
              <span className="text-[13px] font-medium text-muted-foreground">
                {repoConfig.length}
              </span>
            )}
          </h2>
          <RepoTable
            repos={repoConfig}
            statuses={data?.repos ?? null}
            sites={views}
            stale={data?.stale}
            now={now}
          />
        </section>
      )}

      {/* Renders nothing until /api/me says the owner is signed in; stays when /api/status fails. */}
      <OwnerPanel now={now} />
    </>
  );
};

export default Home;
