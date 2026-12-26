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

function render(daily: (number | null)[]) {
  act(() => {
    root.render(<UptimeBars daily={daily} />);
  });
}

// 1 day without data, 25 at 100 %, the limits 99.5 (green), 95 (orange), 94.9 (red), 1 without data.
const daily: (number | null)[] = [null, ...Array<number>(25).fill(100), 99.5, 95, 94.9, null];
const row = () => container.querySelector('[role="img"]');
const bars = () => [...container.querySelectorAll('[aria-hidden="true"] > span')].slice(0, 30);
const plain = (value: string | null | undefined) => (value ?? '').replace(/[\u00a0\u202f]/g, ' ');

describe('UptimeBars', () => {
  it('draws 30 bars, colored by threshold, with the theme tokens', () => {
    render(daily);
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

  it('is one image with one sentence: bars hidden, nothing focusable, no list, no tooltip', () => {
    render(daily);
    expect(container.querySelectorAll('[role="img"]')).toHaveLength(1);
    expect(plain(row()?.getAttribute('aria-label'))).toBe(
      'Disponibilité sur 30 jours : 26 jours à 99,5 % ou plus, 1 jour entre 95 et 99,5 %, 1 jour sous 95 %, 2 jours sans donnée',
    );
    for (const bar of bars()) expect(bar.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(container.querySelector('ul, ol, li, a, button, [tabindex], [title]')).toBeNull();
  });

  it('says the sentence in English, without the bands that have no day', async () => {
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    render([...Array<number>(29).fill(100), 99]);
    expect(row()?.getAttribute('aria-label')).toBe(
      'Availability over 30 days: 29 days at 99.5% or more, 1 day between 95 and 99.5%',
    );
    expect(container.textContent).toBe('30 days agotoday');
  });

  it('puts « il y a 30 jours » and « aujourd’hui » under the row, small and muted, 4 px below', () => {
    render(daily);
    const ends = container.querySelector('[role="img"] > div:last-child');
    expect(ends?.textContent).toBe('il y a 30 joursaujourd’hui');
    expect(ends?.className).toContain('text-xs');
    expect(ends?.className).toContain('text-muted-foreground');
    expect(ends?.className).toContain('mt-1');
  });

  it('renders nothing when every day is null', () => {
    render(Array<null>(30).fill(null));
    expect(container.innerHTML).toBe('');
  });
});
