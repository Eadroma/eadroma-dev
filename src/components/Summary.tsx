import React, { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Summary as SummaryData } from '@/lib/summary';
import { formatExact, formatRelative } from '@/lib/relativeTime';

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
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const lng = i18n.resolvedLanguage ?? 'en';
  const date = new Date(iso);
  const open = (hovered || focused) && !dismissed;

  // WCAG 1.4.13: Escape hides the tooltip however it opened, hover alone included.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDismissed(true);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  // Hovering the tooltip itself keeps it open (1.4.13 hoverable): the handlers sit on the wrapper.
  return (
    <span
      className="relative inline-flex"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => {
        setHovered(false);
        if (!focused) setDismissed(false);
      }}
    >
      {/* A button so the keyboard can reach the exact time. */}
      <button
        type="button"
        aria-describedby={tooltipId}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setDismissed(false);
        }}
        className="inline-flex min-h-11 cursor-default items-center rounded-md underline decoration-dotted underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {t('home.summary.checked')}&nbsp;
        <time dateTime={iso}>{formatRelative(date, now, lng)}</time>
      </button>
      <span
        id={tooltipId}
        role="tooltip"
        className={`absolute bottom-full left-0 z-10 mb-1 w-max max-w-64 rounded-md bg-foreground px-2.5 py-1.5 text-sm text-background shadow-lg ${
          open ? 'block' : 'hidden'
        }`}
      >
        {formatExact(date, lng)}
      </span>
    </span>
  );
};

const Summary: React.FC<SummaryProps> = ({ summary, checkedAt, stale, now }) => {
  const { t } = useTranslation();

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

  const { down, slow } = summary;
  let headline: string;
  if (summary.tone === 'none') headline = t('home.summary.none');
  else if (down.length > 0)
    // With sites down, the slow ones get their own sentence and names (Designer, PR #13).
    headline = [
      t('home.summary.down', { count: down.length, names: down.join(', ') }),
      ...(slow.length > 0
        ? [t('home.summary.slowNamed', { count: slow.length, names: slow.join(', ') })]
        : []),
    ].join(' · ');
  else
    headline =
      t('home.summary.answering', { count: summary.answering, total: summary.checked }) +
      (slow.length > 0 ? t('home.summary.slow', { count: slow.length }) : '');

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
        <CheckedAt iso={checkedAt} now={now} />
        {/* stale: GitHub did not answer, so the CI count is unknown; the table says so. */}
        {!stale && summary.ciFailures > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span className="font-semibold text-destructive-text">
              {t('home.summary.ci', { count: summary.ciFailures })}
            </span>
          </>
        )}
      </p>
    </div>
  );
};

export default Summary;
