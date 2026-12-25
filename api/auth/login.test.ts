import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './login.js';
import { STATE_COOKIE } from '../_lib/session.js';

const login = () => GET(new Request('https://eadroma.dev/api/auth/login'));

describe('GET /api/auth/login', () => {
  beforeEach(() => {
    vi.stubEnv('DISCORD_CLIENT_ID', 'client-id');
    vi.stubEnv('DISCORD_CLIENT_SECRET', 'client-secret');
    vi.stubEnv('SESSION_SECRET', 'session-secret-for-tests-only-32+');
    vi.stubEnv('OWNER_DISCORD_ID', '100000000000000001');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('sends the visitor to Discord with the identify scope and a fresh state cookie', () => {
    const res = login();
    const location = new URL(res.headers.get('location') ?? '');
    expect(location.origin + location.pathname).toBe('https://discord.com/oauth2/authorize');
    expect(location.searchParams.get('scope')).toBe('identify');
    expect(location.searchParams.get('response_type')).toBe('code');
    expect(location.searchParams.get('redirect_uri')).toBe('https://eadroma.dev/api/auth/callback');
    const state = location.searchParams.get('state') ?? '';
    expect(state).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.headers.getSetCookie()).toEqual([
      `${STATE_COOKIE}=${state}; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax`,
    ]);
    expect(new URL(login().headers.get('location') ?? '').searchParams.get('state')).not.toBe(
      state,
    );
  });

  it('fails closed, without a state, when a variable is missing', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const bad: [string, string][] = [
      ['DISCORD_CLIENT_ID', ''],
      ['DISCORD_CLIENT_SECRET', ''],
      ['SESSION_SECRET', ''],
      ['SESSION_SECRET', 'x'.repeat(31)],
      ['OWNER_DISCORD_ID', ''],
    ];
    for (const [name, value] of bad) {
      const before = process.env[name] ?? '';
      vi.stubEnv(name, value);
      const res = login();
      expect(res.headers.get('location')).toBe('/?login=failed');
      expect(res.headers.getSetCookie()).toEqual([]);
      vi.stubEnv(name, before);
    }
    expect(login().headers.getSetCookie()).toHaveLength(1);
  });
});
