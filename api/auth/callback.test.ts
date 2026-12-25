import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { avatarUrl, GET } from './callback.js';
import { SESSION_COOKIE, STATE_COOKIE, verifySession } from '../_lib/session.js';

// Fake ids and secrets only: this repository becomes public.
const OWNER = '100000000000000001';
const SECRET = 'session-secret-for-tests-only-32+';
const HASH = '0123456789abcdef0123456789abcdef';

const callback = (query: string, state = 'expected-state') =>
  GET(
    new Request(`https://eadroma.dev/api/auth/callback?${query}`, {
      headers: { cookie: `${STATE_COOKIE}=${state}` },
    }),
  );

const setCookie = (res: Response, name: string) =>
  res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`));

describe('GET /api/auth/callback', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubEnv('DISCORD_CLIENT_ID', 'client-id');
    vi.stubEnv('DISCORD_CLIENT_SECRET', 'client-secret');
    vi.stubEnv('SESSION_SECRET', SECRET);
    vi.stubEnv('OWNER_DISCORD_ID', OWNER);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const discordReturns = (user: Record<string, unknown>) =>
    fetchMock
      .mockResolvedValueOnce(Response.json({ access_token: 'token' }))
      .mockResolvedValueOnce(Response.json(user));

  it('gives the owner a signed HttpOnly, Secure, Strict session cookie with an expiry', async () => {
    discordReturns({ id: OWNER, username: 'owner', global_name: 'Owner', avatar: HASH });
    const res = await callback('code=abc&state=expected-state');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const session = setCookie(res, SESSION_COOKIE);
    expect(session).toMatch(/; Path=\/; Max-Age=28800; HttpOnly; Secure; SameSite=Strict$/);
    const token = session?.split(';')[0]?.slice(SESSION_COOKIE.length + 1) ?? '';
    expect(await verifySession(token, SECRET)).toMatchObject({
      sub: OWNER,
      name: 'Owner',
      avatar: `https://cdn.discordapp.com/avatars/${OWNER}/${HASH}.png?size=64`,
    });
    // The state is single use, and the code is exchanged with the redirect URI Discord saw.
    expect(setCookie(res, STATE_COOKIE)).toMatch(/Max-Age=0/);
    const tokenBody = (fetchMock.mock.calls[0] as [string, { body: URLSearchParams }])[1].body;
    expect(tokenBody.get('redirect_uri')).toBe('https://eadroma.dev/api/auth/callback');
  });

  it('sends any other account back to / with the neutral message and no session', async () => {
    discordReturns({ id: '42', username: 'stranger', avatar: null });
    const res = await callback('code=abc&state=expected-state');
    expect(res.headers.get('location')).toBe('/?login=failed');
    expect(setCookie(res, SESSION_COOKIE)).toBeUndefined();
    expect(setCookie(res, STATE_COOKIE)).toMatch(/Max-Age=0/);
  });

  it('refuses a state that does not match the cookie, or is missing, before calling Discord', async () => {
    for (const res of [
      await callback('code=abc&state=attacker-state'),
      await callback('code=abc'),
      await callback('code=abc&state=', ''),
      await GET(new Request('https://eadroma.dev/api/auth/callback?code=abc&state=x')),
    ]) {
      expect(res.headers.get('location')).toBe('/?login=failed');
      expect(setCookie(res, SESSION_COOKIE)).toBeUndefined();
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports a failed code exchange, a refused sign-in or a network error the same way', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 400 }));
    expect((await callback('code=used&state=expected-state')).headers.get('location')).toBe(
      '/?login=failed',
    );
    expect(
      (await callback('error=access_denied&state=expected-state')).headers.get('location'),
    ).toBe('/?login=failed');
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    expect((await callback('code=abc&state=expected-state')).headers.get('location')).toBe(
      '/?login=failed',
    );
  });

  it('fails closed when the owner id is missing or the secret is too short', async () => {
    for (const [name, value] of [
      ['OWNER_DISCORD_ID', ''],
      ['SESSION_SECRET', 'x'.repeat(31)],
    ] as const) {
      vi.stubEnv(name, value);
      const res = await callback('code=abc&state=expected-state');
      expect(res.headers.get('location')).toBe('/?login=failed');
      expect(setCookie(res, SESSION_COOKIE)).toBeUndefined();
      vi.unstubAllEnvs();
      vi.stubEnv('DISCORD_CLIENT_ID', 'client-id');
      vi.stubEnv('DISCORD_CLIENT_SECRET', 'client-secret');
      vi.stubEnv('SESSION_SECRET', SECRET);
      vi.stubEnv('OWNER_DISCORD_ID', OWNER);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('avatarUrl', () => {
  it('builds a CDN URL only from a well-formed hash', () => {
    expect(avatarUrl('1', `a_${HASH}`)).toBe(
      `https://cdn.discordapp.com/avatars/1/a_${HASH}.png?size=64`,
    );
    for (const hash of [null, undefined, '', '../../x', `${HASH}?x=1`]) {
      expect(avatarUrl('1', hash)).toBeNull();
    }
    expect(avatarUrl('../1', HASH)).toBeNull();
  });
});
