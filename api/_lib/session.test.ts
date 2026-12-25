import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  requireOwner,
  sameOrigin,
  SESSION_COOKIE,
  signSession,
  verifySession,
  type Session,
} from './session.js';

// Fake ids and secrets only: this repository becomes public.
const SECRET = 'test-secret-with-enough-entropy-32+';
const OWNER = '100000000000000001';
const inOneHour = () => Math.floor(Date.now() / 1000) + 3600;
const owner = (exp = inOneHour()): Session => ({ sub: OWNER, name: 'Owner', avatar: null, exp });

const withCookie = (value: string) =>
  new Request('https://eadroma.dev/api/me', {
    headers: { cookie: `other=1; ${SESSION_COOKIE}=${value}` },
  });

describe('session cookie', () => {
  beforeEach(() => {
    vi.stubEnv('SESSION_SECRET', SECRET);
    vi.stubEnv('OWNER_DISCORD_ID', OWNER);
  });
  afterEach(() => vi.unstubAllEnvs());

  it('round-trips a signed session', async () => {
    const session = owner();
    const token = await signSession(session, SECRET);
    expect(await verifySession(token, SECRET)).toEqual(session);
    expect(await requireOwner(withCookie(token))).toEqual(session);
  });

  it('rejects a payload edited after signing (forged signature)', async () => {
    const token = await signSession({ ...owner(), sub: '42' }, SECRET);
    const forgedPayload = btoa(JSON.stringify(owner())).replace(/=+$/, '');
    const forged = `${forgedPayload}.${token.split('.')[1] ?? ''}`;
    expect(await verifySession(forged, SECRET)).toBeNull();
    expect(((await requireOwner(withCookie(forged))) as Response).status).toBe(401);
  });

  it('rejects an expired session', async () => {
    const token = await signSession(owner(1000), SECRET);
    expect(await verifySession(token, SECRET, 999_000)).not.toBeNull();
    expect(await verifySession(token, SECRET, 1_000_000)).toBeNull();
    expect(((await requireOwner(withCookie(token))) as Response).status).toBe(401);
  });

  it('rejects another secret, a bad shape, or garbage', async () => {
    const other = await signSession(owner(), 'another-secret');
    const noName = await signSession({ sub: OWNER, exp: inOneHour() } as Session, SECRET);
    for (const token of [other, noName, 'garbage', 'a.b.c', '.', '']) {
      expect(await verifySession(token, SECRET)).toBeNull();
    }
  });

  it('answers 401, uncached, without a cookie or for a session of another account', async () => {
    const stranger = await signSession({ ...owner(), sub: '42' }, SECRET);
    for (const request of [new Request('https://eadroma.dev/api/me'), withCookie(stranger)]) {
      const res = (await requireOwner(request)) as Response;
      expect(res.status).toBe(401);
      expect(res.headers.get('cache-control')).toBe('private, no-store');
    }
  });

  it('fails closed when the owner id or the secret is missing', async () => {
    const token = await signSession(owner(), SECRET);
    vi.stubEnv('OWNER_DISCORD_ID', '');
    expect(((await requireOwner(withCookie(token))) as Response).status).toBe(500);
    vi.stubEnv('OWNER_DISCORD_ID', OWNER);
    vi.stubEnv('SESSION_SECRET', '');
    expect(((await requireOwner(withCookie(token))) as Response).status).toBe(500);
  });

  it('treats a secret shorter than 32 characters as missing, even with a matching cookie', async () => {
    const short = 'x'.repeat(31);
    vi.stubEnv('SESSION_SECRET', short);
    const token = await signSession(owner(), short);
    const res = (await requireOwner(withCookie(token))) as Response;
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'notConfigured' });
    vi.stubEnv('SESSION_SECRET', 'x'.repeat(32));
    expect(
      await requireOwner(withCookie(await signSession(owner(), 'x'.repeat(32)))),
    ).toMatchObject({ sub: OWNER });
  });

  it('tells same-origin requests from cross-site ones', () => {
    const post = (origin?: string) =>
      new Request('https://eadroma.dev/api/auth/logout', {
        method: 'POST',
        headers: origin ? { origin } : {},
      });
    expect(sameOrigin(post('https://eadroma.dev'))).toBe(true);
    expect(sameOrigin(post('https://evil.example'))).toBe(false);
    expect(sameOrigin(post('https://x.eadroma.dev'))).toBe(false);
    expect(sameOrigin(post())).toBe(false);
  });
});
