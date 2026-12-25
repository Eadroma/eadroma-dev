import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './me.js';
import { SESSION_COOKIE, signSession } from './_lib/session.js';

// Fake ids and secrets only: this repository becomes public.
const SECRET = 'session-secret-for-tests-only-32+';
const OWNER = '100000000000000001';

const me = (cookie?: string) =>
  GET(new Request('https://eadroma.dev/api/me', { headers: cookie ? { cookie } : {} }));

describe('GET /api/me', () => {
  beforeEach(() => {
    vi.stubEnv('SESSION_SECRET', SECRET);
    vi.stubEnv('OWNER_DISCORD_ID', OWNER);
  });
  afterEach(() => vi.unstubAllEnvs());

  it('answers 401, private and uncached, without a cookie', async () => {
    const res = await me();
    expect(res.status).toBe(401);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(await res.json()).toEqual({ error: 'unauthenticated' });
  });

  it('answers the owner with name and avatar, private and uncached', async () => {
    const exp = Math.floor(Date.now() / 1000) + 60;
    const token = await signSession({ sub: OWNER, name: 'Owner', avatar: null, exp }, SECRET);
    const res = await me(`${SESSION_COOKIE}=${token}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(await res.json()).toEqual({ owner: true, name: 'Owner', avatar: null });
  });
});
