import { describe, expect, it } from 'vitest';
import { countLevels, parseHistory, uptimeLevel } from './uptime';

const days = Array.from({ length: 30 }, (_, i) =>
  new Date(Date.UTC(2026, 10, 27 + i)).toISOString().slice(0, 10),
);
const full = (value: number | null) => Array<number | null>(30).fill(value);

describe('uptimeLevel', () => {
  it('splits at 99.5 and 95, both included in the upper band', () => {
    expect(uptimeLevel(100)).toBe('up');
    expect(uptimeLevel(99.5)).toBe('up');
    expect(uptimeLevel(99.4)).toBe('mid');
    expect(uptimeLevel(95)).toBe('mid');
    expect(uptimeLevel(94.9)).toBe('low');
    expect(uptimeLevel(0)).toBe('low');
    expect(uptimeLevel(-0)).toBe('low');
    expect(uptimeLevel(99.49)).toBe('mid');
    expect(uptimeLevel(94.99)).toBe('low');
    expect(uptimeLevel(null)).toBe('none');
  });
});

describe('countLevels', () => {
  it('counts the days of each band', () => {
    expect(countLevels([100, 99.5, 99.4, 95, 94.9, null, null])).toEqual({
      up: 2,
      mid: 2,
      low: 1,
      none: 2,
    });
  });
});

describe('parseHistory', () => {
  it('maps each site id to its 30 daily values', () => {
    const daily = [...full(100).slice(0, 29), null];
    const history = parseHistory({ days, sites: [{ id: 'portfolio', daily }] });
    expect(history?.days).toEqual(days);
    expect(history?.sites.get('portfolio')).toEqual(daily);
  });

  it('gives null when stale, so no row is shown', () => {
    expect(
      parseHistory({ days, sites: [{ id: 'portfolio', daily: full(100) }], stale: true }),
    ).toBeNull();
  });

  it('gives null for a stale that is not absent or false, the string "true" included', () => {
    const sites = [{ id: 'portfolio', daily: full(100) }];
    for (const stale of ['true', 1, 'false', null])
      expect(parseHistory({ days, sites, stale })).toBeNull();
    expect(parseHistory({ days, sites, stale: false })?.sites.size).toBe(1);
  });

  it('keeps the first entry of a site id given twice', () => {
    const history = parseHistory({
      days,
      sites: [
        { id: 'portfolio', daily: full(100) },
        { id: 'portfolio', daily: full(50) },
      ],
    });
    expect(history?.sites.get('portfolio')).toEqual(full(100));
    expect(history?.sites.size).toBe(1);
  });

  it('accepts -0 as a value, and rejects days that are not YYYY-MM-DD', () => {
    expect(
      parseHistory({ days, sites: [{ id: 'a', daily: [...full(100).slice(1), -0] }] })?.sites.has(
        'a',
      ),
    ).toBe(true);
    expect(parseHistory({ days: [...days.slice(1), '12/26/2026'], sites: [] })).toBeNull();
  });

  it.each(['2026-13-45', '2026-02-30', '2026-00-10', '2025-02-29'])(
    'rejects %s, shaped like a day but not one',
    (bad) => {
      expect(parseHistory({ days: [...days.slice(1), bad], sites: [] })).toBeNull();
    },
  );

  it('accepts 29 Feb. in a leap year', () => {
    const leap = Array.from({ length: 30 }, (_, i) =>
      new Date(Date.UTC(2028, 1, 1 + i)).toISOString().slice(0, 10),
    );
    expect(leap).toContain('2028-02-29');
    expect(parseHistory({ days: leap, sites: [] })?.days).toEqual(leap);
  });

  it('gives null for an answer that is not a history', () => {
    for (const body of [null, 'x', { days: [], sites: [] }, { days, sites: {} }, { error: 'x' }])
      expect(parseHistory(body)).toBeNull();
  });

  it('leaves out a site with a wrong number of days or odd values', () => {
    const history = parseHistory({
      days,
      sites: [
        { id: 'short', daily: full(100).slice(1) },
        { id: 'over', daily: [...full(100).slice(1), 101] },
        { id: 'text', daily: [...full(100).slice(1), '100'] },
        { id: 'nan', daily: [...full(100).slice(1), Number.NaN] },
        { daily: full(100) },
        { id: 'ok', daily: full(null) },
      ],
    });
    expect([...(history?.sites.keys() ?? [])]).toEqual(['ok']);
  });
});
