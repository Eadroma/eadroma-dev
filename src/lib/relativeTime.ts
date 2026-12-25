const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * "il y a 3 min", "3 days ago": how long before `now` the date was, in the visitor's language.
 * Minutes and hours use the short style (as in mockup A), longer spans the long one. A date in the
 * future (a clock a little ahead) reads as now.
 */
export function formatRelative(date: Date, now: Date, lng: string): string {
  const elapsed = now.getTime() - date.getTime();
  const short = new Intl.RelativeTimeFormat(lng, { numeric: 'always', style: 'short' });
  const long = new Intl.RelativeTimeFormat(lng, { numeric: 'always', style: 'long' });
  if (elapsed < MINUTE)
    return new Intl.RelativeTimeFormat(lng, { numeric: 'auto' }).format(0, 'second');
  if (elapsed < HOUR) return short.format(-Math.floor(elapsed / MINUTE), 'minute');
  if (elapsed < DAY) return short.format(-Math.floor(elapsed / HOUR), 'hour');
  const days = Math.floor(elapsed / DAY);
  if (days < 30) return long.format(-days, 'day');
  if (days < 365) return long.format(-Math.floor(days / 30), 'month');
  return long.format(-Math.floor(days / 365), 'year');
}

/** The exact date and time, for a tooltip: "24 décembre 2026 à 15:36". */
export function formatExact(date: Date, lng: string, timeZone?: string): string {
  return new Intl.DateTimeFormat(lng, { dateStyle: 'long', timeStyle: 'short', timeZone }).format(
    date,
  );
}

/** Day and time apart, for "Données du {{date}} à {{time}}": "24 déc." and "14:05". */
export function formatDayAndTime(
  date: Date,
  lng: string,
  timeZone?: string,
): { date: string; time: string } {
  return {
    date: new Intl.DateTimeFormat(lng, { day: 'numeric', month: 'short', timeZone }).format(date),
    time: new Intl.DateTimeFormat(lng, { hour: 'numeric', minute: '2-digit', timeZone }).format(
      date,
    ),
  };
}
