import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RotateCw, TriangleAlert } from 'lucide-react';
import { sites } from '@/config/sites';
import { LOGOUT_EVENT, sharedMe } from '@/lib/session';
import { formatExact, formatRelative } from '@/lib/relativeTime';
import {
  OWNER_ERRORS,
  SEVERITIES,
  type DependabotSummary,
  type Outage,
  type OwnerRepoStatus,
  type OwnerResponse,
  type Severity,
} from '@/types/owner';
import { CI_STATES, type CiState } from '@/types/status';

interface OwnerPanelProps {
  now: Date;
}

/**
 * hidden: not the owner (or signed out), nothing rendered and nothing private asked for.
 * error: /api/owner failed as a whole; the panel says so in one line.
 */
type Load =
  | { kind: 'hidden' }
  | { kind: 'loading' }
  | { kind: 'ready'; data: OwnerResponse }
  | { kind: 'error' };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;
const isDate = (value: unknown): value is string =>
  typeof value === 'string' && !Number.isNaN(Date.parse(value));
const isOwnerError = (value: unknown) =>
  value === undefined || (OWNER_ERRORS as readonly unknown[]).includes(value);

// `owner/name` with GitHub's characters only, no "." or ".." name: links to github.com are built
// from these two parts, never taken from the answer as a URL.
const FULL_NAME = /^([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9._-]{1,100})$/;
const repoPath = (fullName: string) => {
  const match = FULL_NAME.exec(fullName);
  if (!match || /^\.+$/.test(match[2])) return null;
  return `${encodeURIComponent(match[1])}/${encodeURIComponent(match[2])}`;
};

const isAlert = (a: unknown): a is DependabotSummary =>
  isObject(a) &&
  typeof a.fullName === 'string' &&
  repoPath(a.fullName) !== null &&
  isCount(a.total) &&
  (a.more === undefined || typeof a.more === 'boolean') &&
  isObject(a.bySeverity) &&
  SEVERITIES.every((s) => isCount((a.bySeverity as Record<string, unknown>)[s])) &&
  Array.isArray(a.packages) &&
  (a.packages as unknown[]).every((p) => typeof p === 'string');

const isRepo = (r: unknown): r is OwnerRepoStatus =>
  isObject(r) &&
  typeof r.fullName === 'string' &&
  repoPath(r.fullName) !== null &&
  (CI_STATES as readonly unknown[]).includes(r.ci) &&
  isCount(r.openPrs) &&
  isDate(r.lastCommitAt) &&
  typeof r.isPrivate === 'boolean';

// Names come from the public config: an outage of an unknown site id is dropped.
const siteNames = new Map(sites.map((site) => [site.id, site.name]));

const isOutage = (o: unknown): o is Outage =>
  isObject(o) &&
  typeof o.siteId === 'string' &&
  siteNames.has(o.siteId) &&
  isDate(o.start) &&
  isDate(o.end) &&
  Date.parse(o.end) >= Date.parse(o.start);

/** Most recent start first, whatever order the answer used. */
const byStartDesc = (a: Outage, b: Outage) => Date.parse(b.start) - Date.parse(a.start);

/** Keeps what follows src/types/owner.ts, drops odd entries; null when it is not that answer. */
function parseOwner(body: unknown): OwnerResponse | null {
  if (!isObject(body) || !isDate(body.checkedAt)) return null;
  if (!Array.isArray(body.alerts) || !Array.isArray(body.repos)) return null;
  if (!isOwnerError(body.alertsError) || !isOwnerError(body.reposError)) return null;
  if (!isOwnerError(body.outagesError)) return null;
  // No list at all: the log is shown as unavailable, never as « no outage ».
  const outages = Array.isArray(body.outages)
    ? (body.outages as unknown[]).filter(isOutage).sort(byStartDesc)
    : null;
  return {
    checkedAt: body.checkedAt,
    alerts: (body.alerts as unknown[]).filter(isAlert),
    ...(body.alertsError !== undefined && {
      alertsError: body.alertsError as OwnerResponse['alertsError'],
    }),
    repos: (body.repos as unknown[]).filter(isRepo),
    ...(body.reposError !== undefined && {
      reposError: body.reposError as OwnerResponse['reposError'],
    }),
    outages: outages ?? [],
    ...((body.outagesError !== undefined || outages === null) && {
      outagesError: (body.outagesError ?? 'unavailable') as NonNullable<
        OwnerResponse['outagesError']
      >,
    }),
  };
}

const ciDots: Record<CiState, string> = {
  success: 'bg-online',
  failure: 'bg-destructive',
  pending: 'bg-idle',
  none: 'bg-soon',
};

// The CI dot tokens, for the worst severity of a repository: the word stays next to it.
const severityDots: Record<Severity, string> = {
  critical: 'bg-destructive',
  high: 'bg-destructive',
  medium: 'bg-idle',
  low: 'bg-soon',
};

const worstDot = (alert: DependabotSummary) => {
  const worst = SEVERITIES.find((s) => alert.bySeverity[s] > 0);
  return worst ? severityDots[worst] : 'bg-soon';
};

const focus = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring';
// As in mockup A: name, state, detail side by side, the names on a fixed 16rem from lg; at
// 360 px one under the other, so a long name keeps its width.
const row =
  'grid grid-cols-1 items-center gap-y-0.5 border-t border-border pb-2.5 text-sm sm:grid-cols-[minmax(0,1.6fr)_1fr_1fr] sm:gap-3 sm:py-1 lg:grid-cols-[16rem_minmax(0,1.4fr)_minmax(0,1fr)]';
const detail = 'text-muted-foreground max-sm:text-[13px]';
const dot = 'size-2.5 shrink-0 rounded-full';
const groupTitle = 'mt-3 mb-1 text-xs font-semibold text-muted-foreground uppercase';
const empty =
  'flex min-h-11 items-center border-t border-border py-2 text-sm text-muted-foreground';
const repoLink = `inline-flex min-h-11 max-w-full items-center justify-self-start rounded-md font-semibold [overflow-wrap:anywhere] hover:underline ${focus}`;

const MINUTE = 60_000;

/**
 * An outage's length as i18n parts, largest unit first, two units at most: « 2 h 5 min »,
 * « 1 jour 3 h », « 12 min »; under a minute, « moins d’une minute ». On purpose, past a day the
 * minutes are dropped and a zero hour is not said: 24 h 05 reads « 1 jour ». The exact start and
 * end are on the same line.
 */
function durationParts(ms: number): { key: string; count?: number }[] {
  const minutes = Math.floor(ms / MINUTE);
  if (minutes < 1) return [{ key: 'owner.outages.lessThanMinute' }];
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const rest = minutes % 60;
  const parts = days
    ? [
        { key: 'owner.outages.days', count: days },
        { key: 'owner.outages.hours', count: hours },
      ]
    : hours
      ? [
          { key: 'owner.outages.hours', count: hours },
          { key: 'owner.outages.minutes', count: rest },
        ]
      : [{ key: 'owner.outages.minutes', count: rest }];
  return parts.filter((part, i) => i === 0 || part.count > 0);
}

/** One short line for a missing part: a word and an icon, never only a color. */
const Notice: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="flex min-h-11 items-center gap-2 border-t border-border py-2 text-sm font-semibold text-idle-text">
    <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
    {children}
  </p>
);

/**
 * « Vue propriétaire », under the public repositories. Rendered only once /api/me answers 200 for
 * the owner; /api/owner is never asked before that, and everything is dropped on sign-out. Every
 * value from GitHub or the outage log is shown as React text.
 */
const OwnerPanel: React.FC<OwnerPanelProps> = ({ now }) => {
  const { t, i18n } = useTranslation();
  const lng = i18n.resolvedLanguage ?? 'en';
  const [load, setLoad] = useState<Load>({ kind: 'hidden' });
  // Bumped by « Réessayer »: runs the effect again (a new /api/me, then /api/owner).
  const [attempt, setAttempt] = useState(0);
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    // A function, not `signal.aborted` inline: it changes between awaits.
    const stopped = () => signal.aborted;
    const onLogout = () => {
      controller.abort();
      setLoad({ kind: 'hidden' });
    };
    window.addEventListener(LOGOUT_EVENT, onLogout);

    void (async () => {
      // Shared with AccountMenu: one /api/me request for both.
      if (!(await sharedMe()) || stopped()) return;
      setLoad({ kind: 'loading' });
      try {
        const res = await fetch('/api/owner', {
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { accept: 'application/json' },
          signal,
        });
        if (stopped()) return;
        // The session ended in between: back to the public page, nothing to show.
        if (res.status === 401) {
          setLoad({ kind: 'hidden' });
          return;
        }
        const data = res.ok ? parseOwner(await res.json()) : null;
        if (stopped()) return;
        setLoad(data ? { kind: 'ready', data } : { kind: 'error' });
      } catch {
        if (!stopped()) setLoad({ kind: 'error' });
      }
    })();

    return () => {
      window.removeEventListener(LOGOUT_EVENT, onLogout);
      controller.abort();
    };
  }, [attempt]);

  // The button removes itself: focus waits on the title, as on the home page's retry.
  const retry = () => {
    titleRef.current?.focus();
    setAttempt((n) => n + 1);
  };

  if (load.kind === 'hidden') return null;

  const data = load.kind === 'ready' ? load.data : null;

  // « 1 haute » never splits over two lines.
  const severities = (alert: DependabotSummary) =>
    SEVERITIES.filter((s) => alert.bySeverity[s] > 0).map((s, i) => (
      <React.Fragment key={s}>
        {i === 0 ? ' · ' : ', '}
        <span className="whitespace-nowrap">
          {t(`owner.severity.${s}`, { count: alert.bySeverity[s] })}
        </span>
      </React.Fragment>
    ));

  return (
    <section
      aria-labelledby="owner-title"
      aria-busy={load.kind === 'loading'}
      className="mt-8 rounded-[10px] border-2 border-primary bg-card p-4"
    >
      <h2
        id="owner-title"
        ref={titleRef}
        tabIndex={-1}
        className="mb-2 flex flex-wrap items-center gap-2 text-lg font-bold outline-none"
      >
        {t('owner.title')}
        <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">
          {t('owner.onlyYou')}
        </span>
      </h2>

      {load.kind === 'loading' && (
        <p role="status" className="flex min-h-11 items-center text-sm text-muted-foreground">
          {t('owner.loading')}
        </p>
      )}

      {load.kind === 'error' && (
        <div role="status" className="border-t border-border">
          <p className="flex min-h-11 items-center gap-2 py-2 text-sm font-semibold text-idle-text">
            <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
            {t('owner.error')}
          </p>
          {/* The home page's retry button, same look and same word. */}
          <button
            type="button"
            onClick={retry}
            className={`mb-1 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md bg-primary px-4 font-semibold text-primary-foreground hover:bg-primary-hover ${focus}`}
          >
            <RotateCw aria-hidden="true" className="size-4" />
            {t('home.error.retry')}
          </button>
        </div>
      )}

      {data && (
        <>
          <h3 id="owner-alerts" className={groupTitle}>
            {t('owner.alertsLabel')}
          </h3>
          {data.alerts.length > 0 && (
            <ul aria-labelledby="owner-alerts">
              {data.alerts.map((alert) => (
                <li key={alert.fullName} className={row}>
                  <a
                    href={`https://github.com/${repoPath(alert.fullName) ?? ''}/security/dependabot`}
                    className={repoLink}
                  >
                    {alert.fullName.split('/')[1]}
                  </a>
                  <span className="flex items-baseline gap-2">
                    <span
                      aria-hidden="true"
                      className={`${dot} mt-1.5 self-start ${worstDot(alert)}`}
                    />
                    <span>
                      {alert.more
                        ? t('owner.alertsMore', { count: alert.total })
                        : t('owner.alerts', { count: alert.total })}
                      {severities(alert)}
                    </span>
                  </span>
                  <span className={`${detail} font-mono text-[13px] [overflow-wrap:anywhere]`}>
                    {alert.packages.length > 0 && (
                      <>
                        <span className="sr-only">{t('owner.packages')} </span>
                        {alert.packages.join(', ')}
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {data.alertsError ? (
            <Notice>
              {data.alertsError === 'forbidden'
                ? t('owner.alertsForbidden')
                : t('owner.alertsUnavailable')}
            </Notice>
          ) : (
            data.alerts.length === 0 && <p className={empty}>{t('owner.noAlerts')}</p>
          )}

          <h3 id="owner-repos" className={groupTitle}>
            {t('owner.reposLabel')}
          </h3>
          {data.repos.length > 0 && (
            <ul aria-labelledby="owner-repos">
              {data.repos.map((repo) => {
                const commit = new Date(repo.lastCommitAt);
                return (
                  <li key={repo.fullName} className={row}>
                    <a
                      href={`https://github.com/${repoPath(repo.fullName) ?? ''}`}
                      className={repoLink}
                    >
                      {repo.fullName.split('/')[1]}
                    </a>
                    <span className="flex flex-wrap items-center gap-x-1.5">
                      {repo.isPrivate ? t('owner.private') : t('owner.public')}
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1.5">
                        <span aria-hidden="true" className={`${dot} ${ciDots[repo.ci]}`} />
                        {t(`home.repos.state.${repo.ci}`)}
                      </span>
                      <span aria-hidden="true">·</span>
                      {t('home.repos.openPrs', { count: repo.openPrs })}
                    </span>
                    <span className={detail}>
                      <time dateTime={repo.lastCommitAt} title={formatExact(commit, lng)}>
                        {formatRelative(commit, now, lng)}
                      </time>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {data.reposError ? (
            <Notice>
              {data.reposError === 'forbidden'
                ? t('owner.reposForbidden')
                : t('owner.reposUnavailable')}
            </Notice>
          ) : (
            data.repos.length === 0 && <p className={empty}>{t('owner.noRepos')}</p>
          )}

          <h3 id="owner-outages" className={groupTitle}>
            {t('owner.outages.title')}
          </h3>
          {data.outages.length > 0 && (
            <ul aria-labelledby="owner-outages">
              {data.outages.map((outage) => {
                const start = new Date(outage.start);
                const end = new Date(outage.end);
                return (
                  <li key={`${outage.siteId}:${outage.start}`} className={row}>
                    <span className="flex min-h-11 items-center font-semibold">
                      {siteNames.get(outage.siteId)}
                    </span>
                    <span className="font-semibold">
                      {durationParts(end.getTime() - start.getTime())
                        .map(({ key, count }) => t(key, { count }))
                        .join(' ')}
                    </span>
                    <span className={detail}>
                      {t('owner.outages.from')}{' '}
                      <time dateTime={outage.start}>{formatExact(start, lng)}</time>{' '}
                      {t('owner.outages.to')}{' '}
                      <time dateTime={outage.end}>{formatExact(end, lng)}</time>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {data.outagesError ? (
            <Notice>{t('owner.outages.unavailable')}</Notice>
          ) : (
            data.outages.length === 0 && <p className={empty}>{t('owner.outages.none')}</p>
          )}
        </>
      )}
    </section>
  );
};

export default OwnerPanel;
