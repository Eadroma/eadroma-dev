import React from 'react';
import { useTranslation } from 'react-i18next';
import { countLevels, UPTIME_LEVELS, uptimeLevel, type UptimeLevel } from '@/lib/uptime';
import { HISTORY_DAYS } from '@/types/history';

interface UptimeBarsProps {
  /** The UTC days of /api/history, `YYYY-MM-DD`, oldest first; the last one is today. */
  days: readonly string[];
  /** One percentage (or null) per day of `days`. */
  daily: readonly (number | null)[];
}

// Designer's choice: the orange is --idle-text (darker in light, the same as --idle in dark), so
// the bar reaches 3:1 on the white card; the state dot keeps --idle. No data: --soon, solid.
const barColors: Record<UptimeLevel, string> = {
  up: 'bg-online',
  mid: 'bg-idle-text',
  low: 'bg-destructive',
  none: 'bg-soon',
};

// The state never rests on the color alone: the worse the day, the shorter the bar, and a day
// without data is a thin line. One height per level, not proportional to the percentage.
const barHeights: Record<UptimeLevel, string> = {
  up: 'h-6',
  mid: 'h-4',
  low: 'h-2',
  none: 'h-0.5',
};

/** « 12 déc. », « 12 déc. et 14 déc. », « 12 déc., 14 déc. et 20 déc. ». */
function joinDates(dates: string[], and: string): string {
  if (dates.length < 2) return dates.join('');
  return `${dates.slice(0, -1).join(', ')} ${and} ${dates[dates.length - 1] ?? ''}`;
}

/** Days under 95 % are dated in the sentence up to this many; beyond, only counted. */
export const MAX_DATED_LOW_DAYS = 3;

/**
 * 30 bars, one per day, under a site card's state. One sentence for screen readers on the row
 * (role="img"), starting with the period, whose counts add up to the days shown; the bars and the
 * ends are aria-hidden. Nothing to focus, nothing to hover: the card stays a single link. Renders
 * nothing when every day is null.
 */
const UptimeBars: React.FC<UptimeBarsProps> = ({ days, daily }) => {
  const { t, i18n } = useTranslation();
  if (daily.every((value) => value === null)) return null;
  const lng = i18n.resolvedLanguage ?? 'en';
  const counts = countLevels(daily);
  // Days are UTC dates: formatted in UTC so « 12 déc. » stays the 12th for every visitor.
  const dayFormat = new Intl.DateTimeFormat(lng, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  const lowDays = days
    .filter((_, i) => uptimeLevel(daily[i] ?? null) === 'low')
    .map((day) => dayFormat.format(new Date(`${day}T00:00:00Z`)));
  const parts = UPTIME_LEVELS.filter((level) => counts[level] > 0).map((level) =>
    level === 'low' && lowDays.length <= MAX_DATED_LOW_DAYS
      ? t('home.sites.uptime.lowDated', {
          count: counts.low,
          dates: joinDates(lowDays, t('home.sites.uptime.and')),
        })
      : t(`home.sites.uptime.${level}`, { count: counts[level] }),
  );

  return (
    <div
      role="img"
      aria-label={t('home.sites.uptime.label', { days: HISTORY_DAYS, parts: parts.join(', ') })}
    >
      <div
        aria-hidden="true"
        className="grid h-6 grid-cols-[repeat(30,minmax(0,1fr))] items-end gap-0.5"
      >
        {daily.map((value, i) => {
          const level = uptimeLevel(value);
          return <span key={i} className={`rounded-xs ${barColors[level]} ${barHeights[level]}`} />;
        })}
      </div>
      <div
        aria-hidden="true"
        className="mt-1 flex justify-between gap-2 text-xs text-muted-foreground"
      >
        {/* The oldest bar is HISTORY_DAYS - 1 days back: today is one of the days. */}
        <span>{t('home.sites.uptime.start', { count: HISTORY_DAYS - 1 })}</span>
        <span>{t('home.sites.uptime.end')}</span>
      </div>
    </div>
  );
};

export default UptimeBars;
