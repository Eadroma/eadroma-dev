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
    const map = parseHistory({ days, sites: [{ id: 'portfolio', daily }] });
    expect(map?.get('portfolio')).toEqual(daily);
  });

  it('gives null when stale, so no row is shown', () => {
    expect(
      parseHistory({ days, sites: [{ id: 'portfolio', daily: full(100) }], stale: true }),
    ).toBeNull();
  });

  it('gives null for an answer that is not a history', () => {
    for (const body of [null, 'x', { days: [], sites: [] }, { days, sites: {} }, { error: 'x' }])
      expect(parseHistory(body)).toBeNull();
  });

  it('leaves out a site with a wrong number of days or odd values', () => {
    const map = parseHistory({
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
    expect([...(map?.keys() ?? [])]).toEqual(['ok']);
  });
});
