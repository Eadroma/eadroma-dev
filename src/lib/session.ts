// The owner's session as the browser sees it. The cookie is HttpOnly: only /api/me can say who
// is signed in, and the server re-checks the session on every private request.

export interface Me {
  owner: true;
  name: string;
  avatar: string | null;
}

/** A plain link, not fetch: the sign-in is a top-level navigation to Discord and back. */
export const LOGIN_URL = '/api/auth/login';

export const isMe = (value: unknown): value is Me => {
  if (typeof value !== 'object' || value === null) return false;
  const me = value as Partial<Me>;
  return (
    me.owner === true &&
    typeof me.name === 'string' &&
    (me.avatar === null || typeof me.avatar === 'string')
  );
};

/** The signed-in owner, or null for anyone else, a network error, or `npm run dev` (no api/). */
export async function fetchMe(signal?: AbortSignal): Promise<Me | null> {
  try {
    const res = await fetch('/api/me', { credentials: 'same-origin', cache: 'no-store', signal });
    if (!res.ok) return null;
    const body: unknown = await res.json();
    return isMe(body) ? body : null;
  } catch {
    return null;
  }
}

/** Sent on window after a successful sign-out: private views (OwnerPanel) clear themselves. */
export const LOGOUT_EVENT = 'owner-logout';

let shared: Promise<Me | null> | null = null;

/**
 * /api/me for the components of one render: callers in the same task share one request, so
 * AccountMenu and OwnerPanel, whose effects run together, make a single request. The share ends
 * at the next microtask, so a slow or hung request never answers a later caller (a sign-out or a
 * 401 is never reused). It takes no signal: one caller leaving must not cancel the other's answer,
 * each ignores it on its own instead.
 */
export function sharedMe(): Promise<Me | null> {
  if (!shared) {
    shared = fetchMe();
    queueMicrotask(() => {
      shared = null;
    });
  }
  return shared;
}

/** True when the server cleared the session cookie. */
export async function logout(): Promise<boolean> {
  try {
    const res = await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
    if (res.ok) window.dispatchEvent(new Event(LOGOUT_EVENT));
    return res.ok;
  } catch {
    return false;
  }
}

/** The first letter of the name, for the round avatar (the CSP keeps Discord's images out). */
export const initial = (name: string) => (Array.from(name.trim())[0] ?? '?').toLocaleUpperCase();

/**
 * True when the callback sent us back with `?login=failed` (api/_lib/session.ts LOGIN_FAILED).
 * Removes the parameter, so a reload or a shared link does not show the message again.
 */
export function takeLoginFailed(location: Location = window.location): boolean {
  const url = new URL(location.href);
  if (url.searchParams.get('login') !== 'failed') return false;
  url.searchParams.delete('login');
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  return true;
}
