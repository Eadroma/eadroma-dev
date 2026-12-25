// Owner session: a signed cookie, no store. Adapted from the portfolio's admin session
// (Eadroma/Discord-Portfolio, api/_lib/session.ts). Files under api/_lib are helpers, not routes
// (Vercel skips "_").
//
// `__Host-` makes the browser refuse the cookie unless it is Secure, has Path=/ and no Domain,
// so a site on a subdomain (x.eadroma.dev) can neither read nor overwrite it.

export const SESSION_COOKIE = '__Host-owner_session';
export const STATE_COOKIE = '__Host-owner_oauth_state';
export const SESSION_SECONDS = 8 * 60 * 60;
export const STATE_SECONDS = 10 * 60;
/** Where every failed sign-in lands (src/lib/session.ts reads it): one neutral message, whatever the reason. */
export const LOGIN_FAILED = '/?login=failed';

const encoder = new TextEncoder();

const toBase64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

const fromBase64Url = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

const hmacKey = (secret: string) =>
  crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);

export interface Session {
  /** Discord user id */
  sub: string;
  /** Display name, shown in the header */
  name: string;
  /** Discord CDN avatar URL, or null when the account has none */
  avatar: string | null;
  /** expiry, seconds since epoch */
  exp: number;
}

export async function signSession(session: Session, secret: string): Promise<string> {
  const payload = toBase64Url(encoder.encode(JSON.stringify(session)));
  const signature = await crypto.subtle.sign(
    'HMAC',
    await hmacKey(secret),
    encoder.encode(payload),
  );
  return `${payload}.${toBase64Url(new Uint8Array(signature))}`;
}

/** The session if the signature holds and it has not expired; null for anything else. */
export async function verifySession(
  token: string,
  secret: string,
  now = Date.now(),
): Promise<Session | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, signature] = parts as [string, string];
  if (!payload || !signature) return null;
  try {
    // crypto.subtle.verify compares in constant time.
    const valid = await crypto.subtle.verify(
      'HMAC',
      await hmacKey(secret),
      fromBase64Url(signature),
      encoder.encode(payload),
    );
    if (!valid) return null;
    const session = JSON.parse(
      new TextDecoder().decode(fromBase64Url(payload)),
    ) as Partial<Session>;
    if (
      typeof session.sub !== 'string' ||
      typeof session.name !== 'string' ||
      (session.avatar !== null && typeof session.avatar !== 'string') ||
      typeof session.exp !== 'number'
    ) {
      return null;
    }
    if (session.exp * 1000 <= now) return null;
    return { sub: session.sub, name: session.name, avatar: session.avatar, exp: session.exp };
  } catch {
    return null;
  }
}

export function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return value.join('=');
  }
  return null;
}

/**
 * The session is Strict, as in the portfolio: never sent on a request started by another site.
 * The state is Lax: the callback is a top-level navigation coming from discord.com and needs it.
 */
export const cookie = (name: string, value: string, maxAge: number, sameSite: 'Strict' | 'Lax') =>
  `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=${sameSite}`;

/** Every auth response is per user: never stored by the CDN or the browser. */
export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

export function redirect(location: string, cookies: string[] = []) {
  const headers = new Headers({ Location: location, 'Cache-Control': 'private, no-store' });
  for (const c of cookies) headers.append('Set-Cookie', c);
  return new Response(null, { status: 302, headers });
}

/**
 * Built from the request, so no env variable holds it. Must be listed exactly in the Discord
 * app's OAuth2 redirects for each origin: https://eadroma.dev/api/auth/callback in production.
 */
export const callbackUrl = (request: Request) => new URL('/api/auth/callback', request.url).href;

/** Shorter secrets are guessable offline from one cookie: treated as missing. */
export const MIN_SECRET_LENGTH = 32;

/** The configured session secret, or null when it is missing or too short. */
export const sessionSecret = () => {
  const secret = process.env.SESSION_SECRET;
  return secret && secret.length >= MIN_SECRET_LENGTH ? secret : null;
};

/** The configured owner id, or null when sign-in is disabled. Server-only, never VITE_. */
export const ownerId = () => process.env.OWNER_DISCORD_ID?.trim() || null;

/**
 * Lets the request through only with a valid session cookie for the configured owner.
 * Returns the session, or the Response to send back.
 */
export async function requireOwner(request: Request): Promise<Session | Response> {
  const secret = sessionSecret();
  const owner = ownerId();
  if (!secret || !owner) return json({ error: 'notConfigured' }, 500);

  const token = readCookie(request, SESSION_COOKIE);
  const session = token ? await verifySession(token, secret) : null;
  // A session signed for a previous owner id stops working when the env changes.
  if (session?.sub !== owner) return json({ error: 'unauthenticated' }, 401);
  return session;
}

/**
 * Blocks cross-site writes. The Strict cookie already stays home on cross-site requests;
 * this is the second lock, in case a browser ignores SameSite.
 */
export const sameOrigin = (request: Request) =>
  request.headers.get('origin') === new URL(request.url).origin;
