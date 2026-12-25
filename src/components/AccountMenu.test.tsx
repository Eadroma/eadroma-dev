// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@/i18n';
import AccountMenu from './AccountMenu';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;
const fetchMock = vi.fn();

beforeEach(async () => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  await i18n.changeLanguage('fr');
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

const OWNER = { owner: true, name: 'owner', avatar: null };

async function render(me: Response) {
  fetchMock.mockResolvedValueOnce(me);
  await act(async () => {
    root.render(<AccountMenu />);
    await Promise.resolve();
  });
}

const accountButton = () => container.querySelector<HTMLButtonElement>('button[aria-expanded]');
const byText = (text: string) =>
  [...container.querySelectorAll<HTMLElement>('a, button')].find((el) => el.textContent === text);

describe('AccountMenu', () => {
  it('shows « Connexion », a link to /api/auth/login, to anyone not signed in', async () => {
    await render(Response.json({ error: 'unauthenticated' }, { status: 401 }));
    expect(byText('Connexion')?.getAttribute('href')).toBe('/api/auth/login');
    expect(accountButton()).toBeNull();
    expect(container.querySelector('[role="status"]')).toBeNull();
  });

  it('shows the neutral message after a refused sign-in, and clears it from the address', async () => {
    window.history.replaceState(null, '', '/?login=failed');
    await render(Response.json({ error: 'unauthenticated' }, { status: 401 }));
    expect(container.querySelector('[role="status"]')?.textContent).toBe(
      'La connexion n’a pas abouti.',
    );
    expect(window.location.search).toBe('');
    act(() => {
      container.querySelector<HTMLButtonElement>('button[aria-label="Fermer"]')?.click();
    });
    expect(container.querySelector('[role="status"]')).toBeNull();
  });

  it('turns into the owner’s avatar, with a menu that signs out', async () => {
    await render(Response.json(OWNER));
    expect(byText('Connexion')).toBeUndefined();
    const button = accountButton();
    expect(button?.getAttribute('aria-label')).toBe('Compte de owner');
    expect(button?.textContent).toBe('O');
    expect(button?.getAttribute('aria-expanded')).toBe('false');

    act(() => button?.click());
    expect(button?.getAttribute('aria-expanded')).toBe('true');
    const menu = document.getElementById(button?.getAttribute('aria-controls') ?? '');
    expect(menu?.textContent).toContain('Connecté : owner');
    expect(document.activeElement).toBe(byText('Déconnexion'));

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await act(async () => {
      byText('Déconnexion')?.click();
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/auth/logout',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(accountButton()).toBeNull();
    expect(byText('Connexion')).toBeDefined();
  });

  it('says so when signing out fails, and keeps the session shown', async () => {
    await render(Response.json(OWNER));
    act(() => accountButton()?.click());
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 403 }));
    await act(async () => {
      byText('Déconnexion')?.click();
      await Promise.resolve();
    });
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      'La déconnexion a échoué. Réessaie.',
    );
    expect(accountButton()).not.toBeNull();
  });

  it('closes the menu with Escape and gives the focus back', async () => {
    await render(Response.json(OWNER));
    act(() => accountButton()?.click());
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(accountButton()?.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(accountButton());
  });
});
