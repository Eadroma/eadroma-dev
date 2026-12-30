// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import UptimeBars from './UptimeBars';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    await i18n.changeLanguage('fr');
  });
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
});

// 30 UTC days, 27 Nov. to 26 Dec. 2026; index 15 is 12 Dec.
const days = Array.from({ length: 30 }, (_, i) =>
  new Date(Date.UTC(2026, 10, 27 + i)).toISOString().slice(0, 10),
);

function render(daily: (number | null)[], on: readonly string[] = days) {
  act(() => {
    root.render(<UptimeBars days={on} daily={daily} />);
  });
}

/** 30 values: 100 everywhere, then `changes` (index → value). */
const data = (changes: Record<number, number | null>) =>
  days.map((_, i) => (i in changes ? changes[i] : 100));

// 1 without data, 25 at 100 %, the limits 99.5 (green), 95 (orange), 94.9 (red), 1 without data.
const limits: (number | null)[] = [null, ...Array<number>(25).fill(100), 99.5, 95, 94.9, null];
const row = () => container.querySelector('[role="img"]');
const label = () => (row()?.getAttribute('aria-label') ?? '').replace(/[\u00a0\u202f]/g, ' ');
const bars = () => [...container.querySelectorAll('[aria-hidden="true"] > span')].slice(0, 30);
/** The counts of the sentence, which must add up to the 30 days. */
const total = (sentence: string) =>
  [
    ...sentence
      .replace(/^\d+ derniers jours|^Last \d+ days/, '')
      .matchAll(/(\d+) (?:jours?|days?) /g),
  ]
    .map((m) => Number(m[1]))
    .reduce((a, b) => a + b, 0);

describe('UptimeBars', () => {
  it('draws 30 bars, colored by threshold, with the theme tokens', () => {
    render(limits);
    const classes = bars().map((bar) => bar.className);
    expect(classes).toHaveLength(30);
    expect(classes[0]).toContain('bg-soon');
    expect(classes[1]).toContain('bg-online');
    expect(classes[26]).toContain('bg-online'); // 99.5
    expect(classes[27]).toContain('bg-idle-text'); // 95
    expect(classes[28]).toContain('bg-destructive'); // 94.9
    expect(classes[29]).toContain('bg-soon'); // null
    // A solid gray, never faded; no hex in the classes.
    expect(classes.join(' ')).not.toMatch(/opacity|#/);
  });

  it('colors 99.49 orange and 94.99 red', () => {
    render(data({ 3: 99.49, 4: 94.99 }));
    expect(bars()[3]?.className).toContain('bg-idle-text');
    expect(bars()[4]?.className).toContain('bg-destructive');
  });

  it('gives each level its own height, so the bars read without the color', () => {
    render(limits);
    const height = (i: number) => /(?:^| )(h-\S+)/.exec(bars()[i]?.className ?? '')?.[1];
    expect(height(26)).toBe('h-6'); // 99.5
    expect(height(27)).toBe('h-4'); // 95
    expect(height(28)).toBe('h-2'); // 94.9
    expect(height(29)).toBe('h-0.5'); // null
    // Same baseline for all: the heights compare from the bottom.
    expect(bars()[0]?.parentElement?.className).toContain('items-end');
  });

  it('is one image with one sentence: bars hidden, nothing focusable, no list, no tooltip', () => {
    render(limits);
    expect(container.querySelectorAll('[role="img"]')).toHaveLength(1);
    for (const bar of bars()) expect(bar.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(bars()[0]?.parentElement?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('ul, ol, li, a, button, [tabindex], [title]')).toBeNull();
  });

  // PO's sentence: starts with the period, counts add up to 30, days under 95 % dated up to 3.
  it.each([
    [
      '0 day under 95 %',
      data({ 0: null, 1: null, 10: 97 }),
      '30 derniers jours : 27 jours à 99,5 % ou plus, 1 jour entre 95 et 99,5 %, 2 jours sans donnée',
    ],
    [
      '1 day under 95 %',
      data({ 15: 88.5 }),
      '30 derniers jours : 29 jours à 99,5 % ou plus, 1 jour sous 95 % (12 déc.)',
    ],
    [
      '3 days under 95 %',
      data({ 0: 10, 15: 88.5, 29: 94.99, 5: 95 }),
      '30 derniers jours : 26 jours à 99,5 % ou plus, 1 jour entre 95 et 99,5 %, 3 jours sous 95 % (27 nov., 12 déc. et 26 déc.)',
    ],
    [
      '4 days under 95 %',
      data({ 0: 10, 15: 88.5, 20: 50, 29: 94.99, 28: null }),
      '30 derniers jours : 25 jours à 99,5 % ou plus, 4 jours sous 95 %, 1 jour sans donnée',
    ],
  ])('says the exact sentence in French with %s', (_case, daily, sentence) => {
    render(daily);
    expect(label()).toBe(sentence);
    expect(total(label())).toBe(30);
  });

  it.each([
    [
      data({ 0: null, 10: 97 }),
      'Last 30 days: 28 days at 99.5% or more, 1 day between 95 and 99.5%, 1 day without data',
    ],
    [data({ 15: 88.5 }), 'Last 30 days: 29 days at 99.5% or more, 1 day under 95% (Dec 12)'],
    [
      data({ 0: 10, 15: 88.5, 29: 94.99 }),
      'Last 30 days: 27 days at 99.5% or more, 3 days under 95% (Nov 27, Dec 12 and Dec 26)',
    ],
    [
      data({ 0: 10, 15: 88.5, 20: 50, 29: 94.99 }),
      'Last 30 days: 26 days at 99.5% or more, 4 days under 95%',
    ],
  ])('says the exact sentence in English (%#)', async (daily, sentence) => {
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    render(daily);
    expect(label()).toBe(sentence);
    expect(total(label())).toBe(30);
  });

  it('dates the days in UTC, whatever the visitor’s time zone', () => {
    // 12 Dec. 00:00 UTC is still 11 Dec. in New York: the sentence must keep the 12th.
    const zone = process.env.TZ;
    process.env.TZ = 'America/New_York';
    try {
      expect(new Date('2026-12-12T00:00:00Z').getDate()).toBe(11);
      expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('America/New_York');
      render(data({ 15: 50 }));
      expect(days[15]).toBe('2026-12-12');
      expect(label()).toContain('(12 déc.)');
    } finally {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });

  it('dates days under 95 % across two years, 31 Dec. and 1 Jan.', async () => {
    // 3 Dec. 2026 to 1 Jan. 2027: index 28 is 31 Dec., index 29 is 1 Jan.
    const yearEnd = Array.from({ length: 30 }, (_, i) =>
      new Date(Date.UTC(2026, 11, 3 + i)).toISOString().slice(0, 10),
    );
    render(data({ 28: 80, 29: 90 }), yearEnd);
    expect(label()).toBe(
      '30 derniers jours : 28 jours à 99,5 % ou plus, 2 jours sous 95 % (31 déc. et 1 janv.)',
    );
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    render(data({ 28: 80, 29: 90 }), yearEnd);
    expect(label()).toBe(
      'Last 30 days: 28 days at 99.5% or more, 2 days under 95% (Dec 31 and Jan 1)',
    );
  });

  it('says « il y a 29 jours » on the left: the oldest bar, today being the last of 30', async () => {
    render(limits);
    const ends = container.querySelector('[role="img"] > div:last-child');
    expect(ends?.textContent).toBe('il y a 29 joursaujourd’hui');
    expect(ends?.getAttribute('aria-hidden')).toBe('true');
    expect(ends?.className).toContain('text-xs');
    expect(ends?.className).toContain('text-muted-foreground');
    expect(ends?.className).toContain('mt-1');
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    render(limits);
    expect(container.querySelector('[role="img"] > div:last-child')?.textContent).toBe(
      '29 days agotoday',
    );
  });

  it('renders nothing when every day is null', () => {
    render(Array<null>(30).fill(null));
    expect(container.innerHTML).toBe('');
  });
});
