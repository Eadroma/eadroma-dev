import { describe, expect, it } from 'vitest';
import { POST } from './logout.js';
import { SESSION_COOKIE } from '../_lib/session.js';

const logout = (origin: string) =>
  POST(new Request('https://eadroma.dev/api/auth/logout', { method: 'POST', headers: { origin } }));

describe('POST /api/auth/logout', () => {
  it('clears the session cookie for a same-origin request', () => {
    const res = logout('https://eadroma.dev');
    expect(res.status).toBe(204);
    expect(res.headers.get('set-cookie')).toBe(
      `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`,
    );
  });

  it('refuses a cross-site request and leaves the cookie alone', () => {
    const res = logout('https://evil.example');
    expect(res.status).toBe(403);
    expect(res.headers.get('set-cookie')).toBeNull();
  });
});
