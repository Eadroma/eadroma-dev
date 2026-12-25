// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchMe, initial, isMe, LOGOUT_EVENT, logout, takeLoginFailed } from './session';

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('client session', () => {
  it('accepts only the /api/me shape', () => {
    expect(isMe({ owner: true, name: 'Owner', avatar: null })).toBe(true);
    expect(isMe({ owner: true, name: 'Owner', avatar: 'https://cdn.discordapp.com/a.png' })).toBe(
      true,
    );
    for (const value of [
      null,
      'x',
      {},
      { owner: false, name: 'x', avatar: null },
      { owner: true },
    ]) {
      expect(isMe(value)).toBe(false);
    }
  });

  it('reads /api/me without cache, and gives null on 401, HTML or a network error', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ owner: true, name: 'O', avatar: null }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await fetchMe()).toEqual({ owner: true, name: 'O', avatar: null });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/me',
      expect.objectContaining({ cache: 'no-store' }),
    );

    fetchMock.mockResolvedValueOnce(Response.json({ error: 'unauthenticated' }, { status: 401 }));
    expect(await fetchMe()).toBeNull();
    // `npm run dev` has no api/: Vite answers index.html.
    fetchMock.mockResolvedValueOnce(new Response('<!doctype html>', { status: 200 }));
    expect(await fetchMe()).toBeNull();
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    expect(await fetchMe()).toBeNull();
  });

  it('signs out with a POST', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await logout()).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/logout',
      expect.objectContaining({ method: 'POST' }),
    );
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 403 }));
    expect(await logout()).toBe(false);
  });

  it('tells private views about a successful sign-out only', async () => {
    const listener = vi.fn();
    window.addEventListener(LOGOUT_EVENT, listener);
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 403 }));
    vi.stubGlobal('fetch', fetchMock);
    await logout();
    expect(listener).not.toHaveBeenCalled();
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    await logout();
    expect(listener).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await logout();
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener(LOGOUT_EVENT, listener);
  });

  it('takes the initial of a name', () => {
    expect(initial('owner')).toBe('O');
    expect(initial('  élodie')).toBe('É');
    expect(initial('')).toBe('?');
  });

  it('reads ?login=failed once and removes it from the address', () => {
    window.history.replaceState(null, '', '/?login=failed&x=1#top');
    expect(takeLoginFailed()).toBe(true);
    expect(window.location.pathname + window.location.search + window.location.hash).toBe(
      '/?x=1#top',
    );
    expect(takeLoginFailed()).toBe(false);
  });
});
