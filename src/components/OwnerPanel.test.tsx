// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@/i18n';
import { logout } from '@/lib/session';
import type { OwnerResponse } from '@/types/owner';
import AccountMenu from './AccountMenu';
import OwnerPanel from './OwnerPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;
const now = new Date('2026-12-24T15:39:00Z');

// Fake repository names only: this repository becomes public.
const owner: OwnerResponse = {
  checkedAt: '2026-12-24T15:36:00.000Z',
  alerts: [
    {
      fullName: 'example/public-app',
      total: 3,
      bySeverity: { critical: 1, high: 1, medium: 0, low: 1 },
      packages: ['undici', 'vite'],
    },
    {
      fullName: 'example/budget',
      total: 1,
      bySeverity: { critical: 0, high: 0, medium: 1, low: 0 },
      packages: ['next'],
    },
  ],
  repos: [
    {
      fullName: 'example/private-watch',
      ci: 'success',
      openPrs: 3,
      lastCommitAt: '2026-12-24T14:39:00.000Z',
      language: null,
      isPrivate: true,
    },
  ],
  outages: [
    { siteId: 'pokemmo', start: '2026-12-22T22:00:00.000Z', end: '2026-12-24T01:30:00.000Z' },
    { siteId: 'portfolio', start: '2026-12-20T10:00:00.000Z', end: '2026-12-20T12:05:00.000Z' },
  ],
};

const json = (body: unknown, status = 200) => Promise.resolve(Response.json(body, { status }));
const ME = { owner: true, name: 'Owner', avatar: null };

/** /api/me answers `me`, /api/owner answers `ownerAnswer`; logout always works. */
function server(
  me: () => Promise<Response>,
  ownerAnswer: () => Promise<Response> = () => json(owner),
) {
  return vi.fn<(url: string, init?: RequestInit) => Promise<Response>>((url) => {
    if (url === '/api/me') return me();
    if (url === '/api/owner') return ownerAnswer();
    if (url === '/api/auth/logout') return Promise.resolve(new Response(null, { status: 204 }));
    return json({}, 404);
  });
}
const calls = (mock: ReturnType<typeof server>, url: string) =>
  mock.mock.calls.filter(([u]) => u === url);

async function render(fetchMock: ReturnType<typeof server>) {
  vi.stubGlobal('fetch', fetchMock);
  await act(async () => {
    root.render(<OwnerPanel now={now} />);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

const text = () => (container.textContent ?? '').replace(/[\u00a0\u202f]/g, ' ');

beforeEach(async () => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    await i18n.changeLanguage('fr');
  });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('OwnerPanel', () => {
  it('renders nothing and never asks /api/owner when /api/me says 401', async () => {
    const fetchMock = server(() => json({ error: 'unauthenticated' }, 401));
    await render(fetchMock);
    expect(container.innerHTML).toBe('');
    expect(calls(fetchMock, '/api/me')).toHaveLength(1);
    expect(calls(fetchMock, '/api/owner')).toHaveLength(0);
  });

  it('renders nothing when /api/me is not the owner or fails', async () => {
    for (const me of [
      () => json({ owner: false }),
      () => Promise.reject(new TypeError('offline')),
    ]) {
      const fetchMock = server(me);
      await render(fetchMock);
      expect(container.innerHTML).toBe('');
      expect(calls(fetchMock, '/api/owner')).toHaveLength(0);
    }
  });

  it('shows the framed owner view after /api/me answers 200', async () => {
    const fetchMock = server(() => json(ME));
    await render(fetchMock);
    const [, init] = calls(fetchMock, '/api/owner')[0] ?? [];
    expect(init).toMatchObject({ credentials: 'same-origin', cache: 'no-store' });
    const section = container.querySelector('section');
    expect(section?.querySelector('h2')?.textContent).toBe('Vue propriétaireToi seul');
    expect(text()).toContain('3 alertes · 1 critique, 1 haute, 1 faible');
    expect(text()).toContain('1 alerte · 1 moyenne');
    expect(text()).toContain('undici, vite');
    expect(text()).toContain('privé·CI Réussie·3 PR ouvertes');
    expect(text()).toContain('il y a 1 h');
  });

  it('shows three titled groups: alerts, tracked repositories, then outages', async () => {
    await render(server(() => json(ME)));
    const groups = [...container.querySelectorAll('h3')].map((h) => h.textContent);
    expect(groups).toEqual(['Alertes Dependabot', 'Dépôts suivis', 'Pannes sur 30 jours']);
    const lists = [...container.querySelectorAll('ul')];
    expect(lists.map((ul) => ul.getAttribute('aria-labelledby'))).toEqual([
      'owner-alerts',
      'owner-repos',
      'owner-outages',
    ]);
    expect(lists.map((ul) => ul.querySelectorAll('li').length)).toEqual([2, 1, 2]);
  });

  const outageRows = () =>
    [...container.querySelectorAll('ul[aria-labelledby="owner-outages"] li')].map((li) =>
      (li.textContent ?? '').replace(/[\u00a0\u202f]/g, ' '),
    );
  const outagesAnswer = (outages: unknown, extra: Record<string, unknown> = {}) =>
    server(
      () => json(ME),
      () => json({ ...owner, outages, ...extra }),
    );

  it('lists outages most recent first, with the site, the duration in words and both times', async () => {
    await render(outagesAnswer([...owner.outages].reverse()));
    const rows = outageRows();
    expect(rows).toHaveLength(2);
    // 27 h 30 min: two units at most, the largest first.
    expect(rows[0]).toMatch(/^PokeMMO1 jour 3 hdu .*2026.* au .*2026/);
    expect(rows[1]).toMatch(/^Portfolio2 h 5 mindu /);
    const times = [
      ...container.querySelectorAll('ul[aria-labelledby="owner-outages"] li:first-child time'),
    ].map((time) => time.getAttribute('datetime'));
    expect(times).toEqual(['2026-12-22T22:00:00.000Z', '2026-12-24T01:30:00.000Z']);
  });

  it('says durations in plain words, in French and in English', async () => {
    // One outage a day, each with its own length; the most recent (last) comes first.
    const lengths = [2 * 86_400_000, 3_600_000, 12 * 60_000, 60_000, 30_000];
    const outages = lengths.map((ms, i) => {
      const start = Date.parse(`2026-12-1${i}T10:00:00.000Z`);
      return {
        siteId: 'portfolio',
        start: new Date(start).toISOString(),
        end: new Date(start + ms).toISOString(),
      };
    });
    const durations = () =>
      outageRows().map((row) => row.replace(/^Portfolio/, '').split(/du |from /)[0]);
    await render(outagesAnswer(outages));
    expect(durations()).toEqual(['moins d’une minute', '1 min', '12 min', '1 h', '2 jours']);
    act(() => root.render(null));
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    await render(outagesAnswer(outages));
    expect(text()).toContain('Outages in the last 30 days');
    expect(durations()).toEqual(['less than a minute', '1 min', '12 min', '1 hr', '2 days']);
  });

  it('says 24 h 05 as « 1 jour »: past a day, minutes and a zero hour are dropped on purpose', async () => {
    const start = '2026-12-20T10:00:00.000Z';
    await render(outagesAnswer([{ siteId: 'portfolio', start, end: '2026-12-21T10:05:00.000Z' }]));
    expect(outageRows()[0]).toMatch(/^Portfolio1 jourdu /);
  });

  it('says « Aucune panne sur 30 jours » when the list is empty', async () => {
    await render(outagesAnswer([]));
    expect(text()).toContain('Aucune panne sur 30 jours');
    expect(container.querySelector('ul[aria-labelledby="owner-outages"]')).toBeNull();
  });

  it('says the log is unavailable instead of empty, also when the list is missing', async () => {
    for (const answer of [
      { ...owner, outages: [], outagesError: 'unavailable' },
      { ...owner, outages: undefined },
    ]) {
      act(() => root.render(null));
      await render(
        server(
          () => json(ME),
          () => json(answer),
        ),
      );
      expect(text()).toContain('Journal des pannes indisponible : la base n’a pas répondu.');
      expect(text()).not.toContain('Aucune panne sur 30 jours');
    }
  });

  it('drops outages of an unknown site or with odd dates, shows nothing as HTML', async () => {
    const [first, second] = owner.outages;
    await render(
      outagesAnswer([
        { siteId: '<img src=x onerror=alert(1)>', start: first.start, end: first.end },
        { siteId: 'portfolio', start: 'hier', end: first.end },
        { siteId: 'portfolio', start: first.end, end: first.start },
        second,
      ]),
    );
    expect(outageRows()).toHaveLength(1);
    expect(container.querySelector('img')).toBeNull();
    expect(text()).not.toContain('onerror');
  });

  it('refuses an answer whose outagesError is not a known code', async () => {
    await render(outagesAnswer(owner.outages, { outagesError: 'upstash: HTTP 500 token=abc' }));
    expect(text()).toContain('Vue propriétaire indisponible pour le moment.');
    expect(text()).not.toContain('token');
  });

  it('puts a dot of the worst severity before each alert, the words next to it', async () => {
    const alert = (bySeverity: Record<string, number>, name: string) => ({
      ...owner.alerts[0],
      fullName: `example/${name}`,
      total: 1,
      bySeverity: { critical: 0, high: 0, medium: 0, low: 0, ...bySeverity },
    });
    const answer = {
      ...owner,
      alerts: [
        alert({ critical: 1 }, 'a'),
        alert({ high: 1, low: 1 }, 'b'),
        alert({ medium: 1 }, 'c'),
        alert({ low: 1 }, 'd'),
      ],
    };
    await render(
      server(
        () => json(ME),
        () => json(answer),
      ),
    );
    const dots = [...container.querySelectorAll('ul')[0].querySelectorAll('li')].map(
      (li) => li.querySelector('span[aria-hidden="true"]')?.className ?? '',
    );
    expect(dots.map((c) => c.match(/bg-(destructive|idle|soon)/)?.[0])).toEqual([
      'bg-destructive',
      'bg-destructive',
      'bg-idle',
      'bg-soon',
    ]);
    expect(text()).toContain('1 critique');
    expect(text()).toContain('1 moyenne');
  });

  it('shows the packages in the monospace font', async () => {
    await render(server(() => json(ME)));
    const pkg = [...container.querySelectorAll('.font-mono')].map((el) => el.textContent);
    expect(pkg).toContain('Paquets touchés : undici, vite');
  });

  it('builds github.com links from the names, never takes a URL from the answer', async () => {
    const odd = {
      ...owner,
      alerts: [
        ...owner.alerts,
        { ...owner.alerts[1], fullName: 'https://evil.example/x' },
        { ...owner.alerts[1], fullName: 'example/..' },
      ],
    };
    await render(
      server(
        () => json(ME),
        () => json(odd),
      ),
    );
    const links = [...container.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(links).toEqual([
      'https://github.com/example/public-app/security/dependabot',
      'https://github.com/example/budget/security/dependabot',
      'https://github.com/example/private-watch',
    ]);
  });

  it('shows names as text, never as HTML', async () => {
    const pkg = '<img src=x onerror=alert(1)>';
    const answer = { ...owner, alerts: [{ ...owner.alerts[0], packages: [pkg] }] };
    await render(
      server(
        () => json(ME),
        () => json(answer),
      ),
    );
    expect(container.querySelector('img')).toBeNull();
    expect(text()).toContain(pkg);
  });

  it('says in one short line that the token lacks the Dependabot right', async () => {
    const answer = { ...owner, alerts: [], alertsError: 'forbidden' };
    await render(
      server(
        () => json(ME),
        () => json(answer),
      ),
    );
    expect(text()).toContain(
      'Alertes Dependabot incomplètes : le jeton GitHub n’a pas le droit « Dependabot alerts: read » sur tous les dépôts.',
    );
    expect(text()).not.toContain('Aucune alerte');
  });

  it('says when nothing is open and nothing is tracked', async () => {
    await render(
      server(
        () => json(ME),
        () => json({ ...owner, alerts: [], repos: [], outages: [] }),
      ),
    );
    expect(text()).toContain('Aucune alerte ouverte.');
    expect(text()).toContain('Aucun dépôt suivi.');
    // No empty list for a screen reader to announce.
    expect(container.querySelectorAll('ul')).toHaveLength(0);
  });

  it('says the tracked list is incomplete instead of empty when GitHub left some out', async () => {
    for (const repos of [[], owner.repos]) {
      // A fresh mount each time, so the panel asks again.
      act(() => root.render(null));
      await render(
        server(
          () => json(ME),
          () => json({ ...owner, repos, reposError: 'forbidden' }),
        ),
      );
      expect(text()).toContain(
        'Dépôts suivis incomplets : le jeton n’a pas accès à tous les dépôts.',
      );
      expect(text()).not.toContain('Aucun dépôt suivi.');
    }
    expect(text()).toContain('private-watch');
  });

  it('shows one line when /api/owner fails, and nothing raw', async () => {
    await render(
      server(
        () => json(ME),
        () => json({ error: 'internal', detail: 'Bad credentials' }, 500),
      ),
    );
    expect(text()).toContain('Vue propriétaire indisponible pour le moment.');
    expect(text()).not.toContain('Bad credentials');
    expect(text()).not.toContain('internal');
  });

  it('retries from the error line, focus on the title meanwhile', async () => {
    let fail = true;
    const fetchMock = server(
      () => json(ME),
      () => (fail ? json({ error: 'internal' }, 500) : json(owner)),
    );
    await render(fetchMock);
    const button = [...container.querySelectorAll('button')].find(
      (b) => b.textContent === 'Réessayer',
    );
    expect(button).toBeDefined();
    fail = false;
    await act(async () => {
      button?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(calls(fetchMock, '/api/owner')).toHaveLength(2);
    expect(text()).toContain('private-watch');
    expect(container.querySelector('button')).toBeNull();
    expect(document.activeElement).toBe(container.querySelector('h2'));
  });

  it('hides itself when /api/owner says the session ended', async () => {
    await render(
      server(
        () => json(ME),
        () => json({ error: 'unauthenticated' }, 401),
      ),
    );
    expect(container.innerHTML).toBe('');
  });

  it('shares a single /api/me request with AccountMenu', async () => {
    const fetchMock = server(() => json(ME));
    vi.stubGlobal('fetch', fetchMock);
    await act(async () => {
      root.render(
        <>
          <AccountMenu />
          <OwnerPanel now={now} />
        </>,
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(calls(fetchMock, '/api/me')).toHaveLength(1);
    expect(container.querySelector('button[aria-label]')?.getAttribute('aria-label')).toBe(
      'Compte de Owner',
    );
    expect(text()).toContain('private-watch');
  });

  it('drops every private value on sign-out', async () => {
    const fetchMock = server(() => json(ME));
    await render(fetchMock);
    expect(text()).toContain('private-watch');
    await act(async () => {
      await logout();
    });
    expect(container.innerHTML).toBe('');
  });

  it('cancels a pending /api/owner request on sign-out and never shows its answer', async () => {
    let answer: (r: Response) => void = () => undefined;
    const pending = new Promise<Response>((resolve) => (answer = resolve));
    const fetchMock = server(
      () => json(ME),
      () => pending,
    );
    await render(fetchMock);
    expect(text()).toContain('Chargement de la vue propriétaire…');
    const [, init] = calls(fetchMock, '/api/owner')[0] ?? [];
    await act(async () => {
      await logout();
    });
    expect(init?.signal?.aborted).toBe(true);
    await act(async () => {
      answer(Response.json(owner));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(container.innerHTML).toBe('');
  });
});
