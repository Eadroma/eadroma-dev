import {
  callbackUrl,
  cookie,
  LOGIN_FAILED,
  ownerId,
  readCookie,
  redirect,
  SESSION_COOKIE,
  SESSION_SECONDS,
  sessionSecret,
  signSession,
  STATE_COOKIE,
} from '../_lib/session.js';

interface DiscordUser {
  id: string;
  username: string;
  global_name?: string | null;
  avatar?: string | null;
}

const isDiscordUser = (value: unknown): value is DiscordUser =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as DiscordUser).id === 'string' &&
  typeof (value as DiscordUser).username === 'string';

/** Only a well-formed hash goes into the URL; anything else means no avatar. */
export const avatarUrl = (id: string, hash: string | null | undefined) =>
  hash && /^(a_)?[0-9a-f]{32}$/.test(hash) && /^\d+$/.test(id)
    ? `https://cdn.discordapp.com/avatars/${id}/${hash}.png?size=64`
    : null;

// Discord sends the owner back here with a one-time code. The code becomes a token on the server,
// the token tells us who signed in, and only OWNER_DISCORD_ID gets a session cookie.
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  // The state is single use: cleared on every answer, success or not.
  const clearState = cookie(STATE_COOKIE, '', 0, 'Lax');
  const fail = (reason: string) => {
    // The reason only, never a code, token or Discord's raw message.
    console.warn(`auth/callback: ${reason}`);
    return redirect(LOGIN_FAILED, [clearState]);
  };

  const state = readCookie(request, STATE_COOKIE);
  const code = url.searchParams.get('code');
  if (!code || !state || url.searchParams.get('state') !== state) return fail('bad state or code');

  const { DISCORD_CLIENT_ID: clientId, DISCORD_CLIENT_SECRET: clientSecret } = process.env;
  const secret = sessionSecret();
  const owner = ownerId();
  if (!clientId || !clientSecret || !secret || !owner) return fail('not configured');

  try {
    const tokenResponse = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'authorization_code',
        code,
        redirect_uri: callbackUrl(request),
      }),
    });
    if (!tokenResponse.ok) return fail(`token exchange ${tokenResponse.status}`);
    const { access_token: accessToken } = (await tokenResponse.json()) as {
      access_token?: unknown;
    };
    if (typeof accessToken !== 'string') return fail('no access token');

    const userResponse = await fetch('https://discord.com/api/users/@me', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!userResponse.ok) return fail(`user lookup ${userResponse.status}`);
    const user: unknown = await userResponse.json();
    if (!isDiscordUser(user)) return fail('unexpected user shape');
    // Same neutral answer as any other failure: nothing tells a stranger who the owner is.
    if (user.id !== owner) return fail('not the owner');

    const exp = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
    const session = await signSession(
      {
        sub: user.id,
        name: user.global_name || user.username,
        avatar: avatarUrl(user.id, user.avatar),
        exp,
      },
      secret,
    );
    return redirect('/', [clearState, cookie(SESSION_COOKIE, session, SESSION_SECONDS, 'Strict')]);
  } catch {
    return fail('network error');
  }
}
