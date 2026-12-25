import { describe, expect, it } from 'vitest';
import { formatDayAndTime, formatExact, formatRelative } from './relativeTime';

const now = new Date('2026-12-24T15:36:00Z');
const ago = (ms: number) => new Date(now.getTime() - ms);
const MIN = 60_000;
// Intl puts no-break spaces (U+00A0, U+202F) where these strings have plain ones.
const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, ' ');
const DAY = 24 * 60 * MIN;

describe('formatRelative', () => {
  it.each([
    [30_000, 'maintenant', 'now'],
    [3 * MIN, 'il y a 3 min', '3 min. ago'],
    [3 * 60 * MIN, 'il y a 3 h', '3 hr. ago'],
    [2 * DAY, 'il y a 2 jours', '2 days ago'],
    [91 * DAY, 'il y a 3 mois', '3 months ago'],
    [366 * DAY, 'il y a 1 an', '1 year ago'],
  ])('%i ms ago reads %s / %s', (ms, fr, en) => {
    expect(plain(formatRelative(ago(ms), now, 'fr'))).toBe(fr);
    expect(plain(formatRelative(ago(ms), now, 'en'))).toBe(en);
  });

  it('reads a date slightly in the future as now', () => {
    expect(formatRelative(new Date(now.getTime() + 5000), now, 'fr')).toBe('maintenant');
  });
});

describe('exact dates', () => {
  it('formats the tooltip and the stale line in both languages', () => {
    const date = new Date('2026-12-24T14:05:00Z');
    expect(plain(formatExact(date, 'fr', 'UTC'))).toBe('24 décembre 2026 à 14:05');
    expect(plain(formatExact(date, 'en', 'UTC'))).toBe('December 24, 2026 at 2:05 PM');
    const fr = formatDayAndTime(date, 'fr', 'UTC');
    const en = formatDayAndTime(date, 'en', 'UTC');
    expect([plain(fr.date), plain(fr.time)]).toEqual(['24 déc.', '14:05']);
    expect([plain(en.date), plain(en.time)]).toEqual(['Dec 24', '2:05 PM']);
  });
});
