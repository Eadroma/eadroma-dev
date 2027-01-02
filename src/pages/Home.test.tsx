// @vitest-environment happy-dom
import { act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@/i18n';
import fixture from '@/fixtures/status.json';
import incident from '@/fixtures/status-incident.json';
import Home from './Home';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;

const json = (body: unknown, status = 200) =>
  Promise.resolve(
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }),
  );

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-24T15:39:00Z'));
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
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function render(fetchMock: ReturnType<typeof vi.fn>) {
  vi.stubGlobal('fetch', fetchMock);
  await act(async () => {
    root.render(<Home />);
    await Promise.resolve();
  });
}

// Intl puts no-break spaces (U+00A0, U+202F) where these strings have plain ones.
const plain = (el: Element | null | undefined) =>
  (el?.textContent ?? '').replace(/[\u00a0\u202f]/g, ' ');
const text = () => plain(container);
const statusCalls = (mock: ReturnType<typeof vi.fn>) =>
  mock.mock.calls.filter((call) => (call as unknown[])[0] === '/api/status').length;
const cards = () => [...container.querySelectorAll('article')];
const cardName = (card: Element) => card.querySelector('h3')?.textContent;

describe('Home', () => {
  it('puts the down sites first and says so in the summary', async () => {
    await render(vi.fn(() => json(incident)));
    expect(cards().map(cardName)).toEqual([
      'PokeMMO',
      'Atelier',
      'Budget',
      'Portfolio',
      'Brumegarde',
      'Scriptoria',
      'Dashboard',
      'AL',
      'Agents',
    ]);
    expect(text()).toContain('2 sites ne répondent pas : PokeMMO, Atelier · 1 site lent : Budget');
    expect(text()).toContain('CI rouge sur 2 dépôts');
    expect(text()).toContain('Vérifié il y a 3 min');
    // The state is a word next to the dot, with the code and time.
    expect(plain(cards()[0])).toContain('Hors ligne503 · 96 ms');
    expect(plain(cards()[2])).toContain('Lent200 · 1,4 s');
    const time = container.querySelector('time');
    expect(time?.getAttribute('dateTime')).toBe(incident.checkedAt);
  });

  it('gives each live card one link with a name, and soon cards none', async () => {
    await render(vi.fn(() => json(incident)));
    const portfolio = cards().find((card) => cardName(card) === 'Portfolio');
    const links = portfolio?.querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(links?.[0].getAttribute('href')).toBe('https://portfolio.eadroma.dev/');
    expect(links?.[0].getAttribute('aria-label')).toBe('Ouvrir Portfolio');
    const soon = cards().filter((card) => plain(card).includes('Bientôt'));
    expect(soon.map(cardName)).toEqual(['Dashboard', 'AL', 'Agents']);
    for (const card of soon) {
      expect(card.querySelector('a')).toBeNull();
      expect(card.className).toContain('border-dashed');
    }
  });

  it('says all is well with the configured sites', async () => {
    await render(vi.fn(() => json(fixture)));
    expect(text()).toContain('4 sites sur 4 répondent');
    expect(text()).toContain('CI rouge sur 1 dépôt');
    expect(cardName(cards()[0])).toBe('Portfolio');
  });

  it('fills the repository table', async () => {
    await render(vi.fn(() => json(incident)));
    const rows = [...container.querySelectorAll('tbody tr')];
    expect(rows).toHaveLength(10);
    expect(rows[0].textContent).toContain('Discord-Portfolio');
    expect(rows[0].textContent).toContain('CI Réussie');
    expect(rows[0].textContent).toContain('2 PR ouvertes');
    expect(plain(rows[0])).toContain('il y a 2 h');
    expect(rows[0].querySelector('td a')?.getAttribute('href')).toBe(
      'https://portfolio.eadroma.dev/',
    );
    expect(rows[1].textContent).toContain('CI Échouée');
    expect(rows[1].textContent).toContain('1 PR ouverte');
    expect(rows[2].textContent).toContain('Aucune PR');
    expect(rows[7].textContent).toContain('Aucune CI');
  });

  it('opens GitHub from every repository name, with the same look on each row', async () => {
    await render(vi.fn(() => json(incident)));
    const links = [...container.querySelectorAll('tbody tr')].map((row) => {
      const inName = row.querySelectorAll('th a');
      expect(inName).toHaveLength(1);
      return inName[0];
    });
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual(
      [
        'Discord-Portfolio',
        'AL-command-center',
        'BudgetPlanner',
        'google-dashboard',
        'pokemmo-box',
        'Brumegarde',
        'Scriptoria',
        'Arkan',
        'eadroma-vault',
        'RiotAccountManager',
      ].map((name) => [name, `https://github.com/Eadroma/${name}`]),
    );
    for (const a of links) {
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.getAttribute('rel')).toBe('noopener noreferrer');
      // Blue (text-link) stays for the Site column.
      expect(a.classList.contains('text-foreground')).toBe(true);
      expect(a.classList.contains('text-link')).toBe(false);
      expect(a.className).toBe(links[0].className);
    }
  });

  it('paints a language dot only with a #rrggbb color from GitHub', async () => {
    const repos = incident.repos.map((repo, i) =>
      i === 0
        ? { ...repo, language: { name: 'TypeScript', color: 'red;background:url(x)' } }
        : repo,
    );
    await render(vi.fn(() => json({ ...incident, repos })));
    const dots = [...container.querySelectorAll<HTMLElement>('tbody th [title]')];
    expect(dots[0].getAttribute('style')).toBeNull();
    expect(dots[0].className).toContain('bg-soon');
    expect(dots[1].style.backgroundColor).not.toBe('');
  });

  it('keeps a lone slow site in the count when nothing is down', async () => {
    const sites = incident.sites.map((s) =>
      s.state === 'down' ? { id: s.id, state: 'up', httpStatus: 200, ms: 90 } : s,
    );
    await render(vi.fn(() => json({ ...incident, sites })));
    expect(text()).toContain('6 sites sur 6 répondent, 1 lent');
  });

  it('says when GitHub did not answer, with the sites still fresh', async () => {
    // api/status (#11): stale means GitHub did not answer, and repos is then empty.
    await render(vi.fn(() => json({ ...incident, stale: true, repos: [] })));
    expect(text()).toContain('Vérifié il y a 3 min');
    expect(container.querySelector('#repos-title + [role="status"]')?.textContent).toBe(
      'État des dépôts indisponible : GitHub n’a pas répondu.',
    );
    expect(text()).not.toContain('CI rouge');
    expect(cardName(cards()[0])).toBe('PokeMMO');
    // The rows come from the config and stay, with a dash, never a skeleton.
    const rows = [...container.querySelectorAll('tbody tr')];
    expect(rows).toHaveLength(10);
    expect(container.querySelector('.animate-pulse')).toBeNull();
    expect(plain(rows[0])).toContain('—Non disponible');
  });

  it('says it in English too', async () => {
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    await render(vi.fn(() => json({ ...incident, stale: true, repos: [] })));
    expect(text()).toContain('Checked 3 min. ago');
    expect(text()).toContain('Repository status unavailable: GitHub did not respond.');
    expect(plain(container.querySelector('tbody tr'))).toContain('—Not available');
  });

  it('drops the notice once a later response is no longer stale', async () => {
    await render(vi.fn(() => json({ ...incident, stale: true, repos: [] })));
    expect(text()).toContain('État des dépôts indisponible');
    // A later load (the page opened again): GitHub answers.
    act(() => {
      root.unmount();
    });
    root = createRoot(container);
    await render(vi.fn(() => json(incident)));
    expect(text()).not.toContain('État des dépôts indisponible');
    expect(text()).toContain('CI rouge sur 2 dépôts');
  });

  it('shows a dash, not a skeleton, for a repository the API left out', async () => {
    await render(vi.fn(() => json({ ...incident, repos: incident.repos.slice(1) })));
    const first = container.querySelector('tbody tr');
    expect(first?.querySelector('.animate-pulse')).toBeNull();
    expect(plain(first)).toContain('—Non disponible');
    expect(text()).not.toContain('État des dépôts indisponible');
  });

  it('links a repository to its site unless the API says soon', async () => {
    await render(vi.fn(() => json(incident)));
    const rows = [...container.querySelectorAll('tbody tr')];
    // BudgetPlanner: soon in the config, slow for the API, so linked like its card.
    expect(rows[2].querySelector('td a')?.getAttribute('href')).toBe('https://budget.eadroma.dev/');
    const soon = incident.sites.map((s) =>
      s.id === 'budget' ? { id: 'budget', state: 'soon' } : s,
    );
    act(() => {
      root.unmount();
    });
    root = createRoot(container);
    await render(vi.fn(() => json({ ...incident, sites: soon })));
    const budget = [...container.querySelectorAll('tbody tr')][2];
    expect(budget.querySelector('td a')).toBeNull();
    expect(plain(budget)).toContain('budget.eadroma.dev');
  });

  it('shows the error with a retry button, and keeps the portfolio card', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const fetchMock = vi.fn(() => json({ error: 'unavailable' }, 503));
    await render(fetchMock);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Impossible de charger',
    );
    expect(cards().map(cardName)).toEqual(['Portfolio']);
    expect(container.querySelector('table')).toBeNull();

    fetchMock.mockImplementation(() => json(incident));
    const retry = [...container.querySelectorAll('button')].find(
      (b) => b.textContent === 'Réessayer',
    );
    await act(async () => {
      retry?.click();
      await Promise.resolve();
    });
    // OwnerPanel asks /api/me once too: count the status requests only.
    expect(statusCalls(fetchMock)).toBe(2);
    expect(cards()).toHaveLength(9);
    // Success: focus stays on a stable point, the title, never on body.
    expect(document.activeElement).toBe(container.querySelector('h1'));
  });

  it('puts focus on the new alert when a retry fails again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await render(vi.fn(() => json({ error: 'unavailable' }, 503)));
    const retry = [...container.querySelectorAll('button')].find(
      (b) => b.textContent === 'Réessayer',
    );
    retry?.focus();
    await act(async () => {
      retry?.click();
      await Promise.resolve();
    });
    expect(document.activeElement).toBe(container.querySelector('[role="alert"]'));
  });

  it('treats a body that is not a status as an error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await render(vi.fn(() => json({ checkedAt: 'never', sites: 'x' })));
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('keeps the cards and rows in place while loading', async () => {
    await render(vi.fn(() => new Promise<Response>(() => undefined)));
    expect(container.querySelector('section[aria-busy="true"]')).not.toBeNull();
    expect(cards()).toHaveLength(9);
    expect(container.querySelectorAll('tbody tr')).toHaveLength(10);
    expect(text()).toContain('Vérification des sites…');
    expect(container.querySelectorAll('article a')).toHaveLength(4);
    // No "Bientôt" before the API says so: a gray block stands in every card.
    expect(text()).not.toContain('Bientôt');
    expect(container.querySelectorAll('article .animate-pulse')).toHaveLength(9);
    // The names link to GitHub from the config; the Site column links the four live sites.
    expect(container.querySelectorAll('tbody th a')).toHaveLength(10);
    expect(container.querySelectorAll('tbody td a')).toHaveLength(4);
  });

  it('renders in English', async () => {
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    await render(vi.fn(() => json(incident)));
    expect(text()).toContain('2 sites are not answering: PokeMMO, Atelier · 1 slow site: Budget');
    expect(text()).toContain('CI failing on 2 repositories');
    expect(text()).toContain('Checked 3 min. ago');
  });
});

describe('the exact time tooltip', () => {
  const tooltip = () => container.querySelector<HTMLElement>('[role="tooltip"]');
  const escape = () => {
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
  };

  it('opens on hover and closes with Escape, focus elsewhere (WCAG 1.4.13)', async () => {
    await render(vi.fn(() => json(incident)));
    expect(tooltip()?.className).toContain('hidden');
    act(() => {
      tooltip()?.parentElement?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    });
    expect(tooltip()?.className).toContain('block');
    expect(document.activeElement).not.toBe(container.querySelector('time')?.parentElement);
    escape();
    expect(tooltip()?.className).toContain('hidden');
  });

  it('opens on keyboard focus and closes with Escape', async () => {
    await render(vi.fn(() => json(incident)));
    act(() => {
      container.querySelector<HTMLButtonElement>('button[aria-describedby]')?.focus();
    });
    expect(tooltip()?.className).toContain('block');
    expect(plain(tooltip())).toMatch(/^24 décembre 2026 à \d{2}:36$/);
    escape();
    expect(tooltip()?.className).toContain('hidden');
  });
});

describe('Home, owner view', () => {
  const byUrl = (urls: Record<string, () => Promise<Response>>) =>
    vi.fn((url: string) => (url in urls ? urls[url]() : json({}, 404)));

  it('does not render the owner view nor ask /api/owner for a visitor', async () => {
    const fetchMock = byUrl({
      '/api/status': () => json(fixture),
      '/api/me': () => json({ error: 'unauthenticated' }, 401),
    });
    await render(fetchMock);
    expect(text()).not.toContain('Vue propriétaire');
    expect(fetchMock.mock.calls.map(([url]) => url)).not.toContain('/api/owner');
  });

  it('puts the owner view under the public repositories once signed in', async () => {
    const fetchMock = byUrl({
      '/api/status': () => json(fixture),
      '/api/me': () => json({ owner: true, name: 'Owner', avatar: null }),
      '/api/owner': () => json({ checkedAt: fixture.checkedAt, alerts: [], repos: [] }),
    });
    await render(fetchMock);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const titles = [...container.querySelectorAll('h2')].map((h) => h.id);
    expect(titles).toEqual(['sites-title', 'repos-title', 'owner-title']);
  });
});

describe('Home, availability bars', () => {
  const days = Array.from({ length: 30 }, (_, i) =>
    new Date(Date.UTC(2026, 10, 25 + i)).toISOString().slice(0, 10),
  );
  const history = (extra: Record<string, unknown> = {}) => ({
    days,
    sites: [
      { id: 'portfolio', daily: Array<number>(30).fill(100) },
      { id: 'pokemmo', daily: Array<null>(30).fill(null) },
    ],
    ...extra,
  });
  const byUrl = (historyAnswer: () => Promise<Response>) =>
    vi.fn((url: string) =>
      url === '/api/history'
        ? historyAnswer()
        : url === '/api/status'
          ? json(fixture)
          : json({}, 404),
    );
  const rows = () =>
    cards()
      .filter((card) => card.querySelector('[role="img"]'))
      .map(cardName);
  const settle = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

  it('reads /api/history once and shows the row on a card with data only', async () => {
    const fetchMock = byUrl(() => json(history()));
    await render(fetchMock);
    await settle();
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/history')).toHaveLength(1);
    // PokeMMO has only null: no row.
    expect(rows()).toEqual(['Portfolio']);
  });

  it('ignores a history answer that arrives after its effect was cleaned up', async () => {
    // StrictMode runs the effect twice: the first request is aborted, the second one wins. The
    // first answer comes last and would show bars; the second says stale. Without the aborted
    // check, the late answer would overwrite the newer one. (After a real unmount React 19 drops
    // setState silently, so this replay is where the check shows.)
    let releaseFirst: (response: Response) => void = () => undefined;
    let historyCalls = 0;
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/status') return json(fixture);
      if (url !== '/api/history') return json({}, 404);
      historyCalls += 1;
      if (historyCalls === 1)
        return new Promise<Response>((resolve) => {
          releaseFirst = resolve;
        });
      return json(history({ stale: true }));
    });
    vi.stubGlobal('fetch', fetchMock);
    await act(async () => {
      root.render(
        <StrictMode>
          <Home />
        </StrictMode>,
      );
      await Promise.resolve();
    });
    await settle();
    expect(historyCalls).toBe(2);
    await act(async () => {
      releaseFirst(
        new Response(JSON.stringify(history()), {
          headers: { 'content-type': 'application/json' },
        }),
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(rows()).toEqual([]);
  });

  it.each(['2026-13-45', '2026-02-30'])(
    'hides the rows, without an error, when a day is %s',
    async (bad) => {
      const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      await render(
        byUrl(() => json({ ...history(), days: [...days.slice(0, 15), bad, ...days.slice(16)] })),
      );
      await settle();
      expect(rows()).toEqual([]);
      expect(cards().length).toBeGreaterThan(0);
      expect(errors).not.toHaveBeenCalled();
      errors.mockRestore();
    },
  );

  it('shows no row when the history is stale or fails', async () => {
    for (const answer of [() => json(history({ stale: true })), () => json({}, 500)]) {
      act(() => root.render(null));
      await render(byUrl(answer));
      await settle();
      expect(rows()).toEqual([]);
      expect(cards().length).toBeGreaterThan(0);
    }
  });
});
