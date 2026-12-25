import React, { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TriangleAlert } from 'lucide-react';
import type { Summary as SummaryData } from '@/lib/summary';
import { formatDayAndTime, formatExact, formatRelative } from '@/lib/relativeTime';

interface SummaryProps {
  /** Null while loading. */
  summary: SummaryData | null;
  checkedAt?: string;
  stale?: boolean;
  now: Date;
}

const dots: Record<SummaryData['tone'], string> = {
  ok: 'bg-online',
  slow: 'bg-idle',
  down: 'bg-destructive',
  none: 'bg-soon',
};

/** "il y a 3 min", with the exact time shown on hover and on keyboard focus. */
const CheckedAt: React.FC<{ iso: string; now: Date }> = ({ iso, now }) => {
  const { t, i18n } = useTranslation();
  const tooltipId = useId();
  const [dismissed, setDismissed] = useState(false);
  const lng = i18n.resolvedLanguage ?? 'en';
  const date = new Date(iso);

  return (
    <span className="group relative inline-flex">
      {/* A button so the keyboard can reach the exact time; Escape hides it (WCAG 1.4.13). */}
      <button
        type="button"
        aria-describedby={tooltipId}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setDismissed(true);
        }}
        onBlur={() => setDismissed(false)}
        onMouseLeave={() => setDismissed(false)}
        className="inline-flex min-h-11 cursor-default items-center rounded-md underline decoration-dotted underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {t('home.summary.checked')}&nbsp;
        <time dateTime={iso}>{formatRelative(date, now, lng)}</time>
      </button>
      <span
        id={tooltipId}
        role="tooltip"
        className={`absolute bottom-full left-0 z-10 mb-1 w-max max-w-64 rounded-md bg-foreground px-2.5 py-1.5 text-sm text-background shadow-lg ${
          dismissed ? 'hidden' : 'hidden group-focus-within:block group-hover:block'
        }`}
      >
        {formatExact(date, lng)}
      </span>
    </span>
  );
};

const Summary: React.FC<SummaryProps> = ({ summary, checkedAt, stale, now }) => {
  const { t, i18n } = useTranslation();
  const lng = i18n.resolvedLanguage ?? 'en';

  if (!summary || !checkedAt) {
    return (
      <div aria-busy="true" className="rounded-[10px] bg-card px-[18px] py-4">
        <span className="sr-only">{t('home.summary.loading')}</span>
        <div aria-hidden="true" className="flex h-[25.5px] items-center gap-2.5">
          <span className="size-2.5 rounded-full bg-secondary" />
          <span className="h-4 w-56 max-w-full animate-pulse rounded bg-secondary" />
        </div>
        <div aria-hidden="true" className="flex min-h-11 items-center">
          <span className="h-3.5 w-40 animate-pulse rounded bg-secondary" />
        </div>
      </div>
    );
  }

  const names = summary.down.join(', ');
  const headline =
    summary.tone === 'none'
      ? t('home.summary.none')
      : (summary.down.length > 0
          ? t('home.summary.down', { count: summary.down.length, names })
          : t('home.summary.answering', { count: summary.answering, total: summary.checked })) +
        (summary.slow > 0 ? t('home.summary.slow', { count: summary.slow }) : '');
  const staleAt = formatDayAndTime(new Date(checkedAt), lng);

  return (
    <div className="rounded-[10px] bg-card px-[18px] pt-4 pb-1">
      <p className="flex items-center gap-2.5 text-[17px] font-bold">
        <span
          aria-hidden="true"
          className={`size-2.5 shrink-0 rounded-full ${dots[summary.tone]}`}
        />
        {headline}
      </p>
      <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
        {stale ? (
          <span className="flex min-h-11 items-center gap-1.5 font-semibold text-idle-text">
            <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
            {t('home.summary.stale', staleAt)}
          </span>
        ) : (
          <CheckedAt iso={checkedAt} now={now} />
        )}
        {summary.ciFailures > 0 && (
          <>
            {!stale && <span aria-hidden="true">·</span>}
            <span
              className={`font-semibold text-destructive-text ${stale ? 'basis-full pb-3' : ''}`}
            >
              {t('home.summary.ci', { count: summary.ciFailures })}
            </span>
          </>
        )}
      </p>
    </div>
  );
};

export default Summary;
