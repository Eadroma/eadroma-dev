import React from 'react';
import { useTranslation } from 'react-i18next';
import { countLevels, UPTIME_LEVELS, uptimeLevel, type UptimeLevel } from '@/lib/uptime';

interface UptimeBarsProps {
  /** One percentage (or null) per UTC day, oldest first, as GET /api/history sends them. */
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

/**
 * 30 bars, one per day, under a site card's state. One sentence for screen readers on the row
 * (role="img"), the bars themselves hidden: nothing to focus, nothing to hover, the card stays a
 * single link. Renders nothing when every day is null.
 */
const UptimeBars: React.FC<UptimeBarsProps> = ({ daily }) => {
  const { t } = useTranslation();
  if (daily.every((value) => value === null)) return null;
  const counts = countLevels(daily);
  const parts = UPTIME_LEVELS.filter((level) => counts[level] > 0).map((level) =>
    t(`home.sites.uptime.${level}`, { count: counts[level] }),
  );

  return (
    <div role="img" aria-label={t('home.sites.uptime.label', { parts: parts.join(', ') })}>
      <div aria-hidden="true" className="grid h-6 grid-cols-[repeat(30,minmax(0,1fr))] gap-0.5">
        {daily.map((value, i) => (
          <span key={i} className={`rounded-xs ${barColors[uptimeLevel(value)]}`} />
        ))}
      </div>
      <div
        aria-hidden="true"
        className="mt-1 flex justify-between gap-2 text-xs text-muted-foreground"
      >
        <span>{t('home.sites.uptime.start')}</span>
        <span>{t('home.sites.uptime.end')}</span>
      </div>
    </div>
  );
};

export default UptimeBars;
